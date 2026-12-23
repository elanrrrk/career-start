package com.platform.api.service;

import com.platform.api.dto.FileDownloadUrlResponse;
import com.platform.api.dto.FileUploadResponse;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.CORSConfiguration;
import software.amazon.awssdk.services.s3.model.CORSRule;
import software.amazon.awssdk.services.s3.model.CreateBucketRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutBucketCorsRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedGetObjectRequest;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
public class FileStorageService {

    private static final Logger log = LoggerFactory.getLogger(FileStorageService.class);

    public static final long MAX_FILE_SIZE = 20L * 1024 * 1024;
    private static final int MAX_FILENAME_LENGTH = 120;
    private static final Duration S3_RETRY_COOLDOWN = Duration.ofSeconds(60);

    private static final Set<String> ALLOWED_MIME_TYPES = Set.of(
            "application/pdf",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/zip",
            "application/x-zip-compressed",
            "image/png",
            "image/jpeg",
            "text/plain",
            "text/csv",
            "application/csv",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    private static final Set<String> FORBIDDEN_EXTENSIONS = Set.of(
            ".exe", ".sh", ".bash", ".zsh", ".bat", ".cmd", ".js", ".mjs", ".cjs",
            ".jar", ".msi", ".ps1", ".vbs", ".vbe", ".scr", ".pif", ".com",
            ".dll", ".so", ".dylib", ".py", ".rb", ".pl", ".php", ".html", ".htm",
            ".svg", ".app", ".bin", ".run", ".deb", ".rpm", ".apk", ".iso"
    );

    private final S3Client s3Client;
    private final S3Presigner s3Presigner;
    private final String bucket;
    private final long presignTtlMinutes;
    private final List<String> allowedCorsOrigins;
    private final StorageMode storageMode;
    private final Path localStorageRoot;
    private final String apiBaseUrl;
    private final byte[] signingKeyBytes;

    private volatile boolean bucketInitialized = false;
    private volatile Instant lastS3FailureAt = null;

    public FileStorageService(
            S3Client s3Client,
            S3Presigner s3Presigner,
            @Value("${app.s3.bucket}") String bucket,
            @Value("${app.s3.presign-ttl-minutes:15}") long presignTtlMinutes,
            @Value("${app.cors.allowed-origins:http://localhost:3000,http://localhost:5173,http://127.0.0.1:5173}") String allowedCorsOriginsRaw,
            @Value("${app.storage.mode:auto}") String storageModeRaw,
            @Value("${app.storage.local-dir:./data/uploads}") String localDir,
            @Value("${app.api-base-url:http://localhost:8080/api/v1}") String apiBaseUrl,
            @Value("${app.jwt.secret}") String signingSecret
    ) {
        this.s3Client = s3Client;
        this.s3Presigner = s3Presigner;
        this.bucket = bucket;
        this.presignTtlMinutes = presignTtlMinutes;
        this.allowedCorsOrigins = Arrays.stream(allowedCorsOriginsRaw.split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .toList();
        this.storageMode = StorageMode.from(storageModeRaw);
        this.localStorageRoot = Paths.get(localDir).toAbsolutePath().normalize();
        this.apiBaseUrl = apiBaseUrl.endsWith("/") ? apiBaseUrl.substring(0, apiBaseUrl.length() - 1) : apiBaseUrl;
        this.signingKeyBytes = signingSecret.getBytes(StandardCharsets.UTF_8);
    }

    @PostConstruct
    public void initStorageOnStartup() {
        ensureLocalDirectoryQuietly();
        if (storageMode == StorageMode.LOCAL) {
            log.info("Файловое хранилище работает в локальном режиме: {}", localStorageRoot);
            return;
        }
        try {
            ensureBucketExists();
            log.info("S3-бакет '{}' успешно инициализирован", bucket);
        } catch (Exception ex) {
            lastS3FailureAt = Instant.now();
            if (storageMode == StorageMode.AUTO) {
                log.warn("S3-хранилище недоступно ({}). Включен автоматический fallback в локальную папку {}",
                        ex.getMessage(), localStorageRoot);
            } else {
                log.warn("Не удалось проверить S3-бакет '{}' при старте приложения: {}", bucket, ex.getMessage());
            }
        }
    }

    private void ensureLocalDirectoryQuietly() {
        try {
            Files.createDirectories(localStorageRoot);
        } catch (IOException ex) {
            log.warn("Не удалось создать локальную директорию '{}': {}", localStorageRoot, ex.getMessage());
        }
    }

    public synchronized void ensureBucketExists() {
        if (bucketInitialized) {
            return;
        }
        try {
            s3Client.headBucket(HeadBucketRequest.builder().bucket(bucket).build());
        } catch (NoSuchBucketException ex) {
            createPrivateBucket();
        } catch (S3Exception ex) {
            if (ex.statusCode() == 404) {
                createPrivateBucket();
            } else {
                throw ex;
            }
        }

        configureBucketCorsQuietly();
        bucketInitialized = true;
    }

    private void createPrivateBucket() {
        log.info("Создание приватного S3-бакета '{}'", bucket);
        s3Client.createBucket(CreateBucketRequest.builder().bucket(bucket).build());
    }

    private void configureBucketCorsQuietly() {
        if (allowedCorsOrigins.isEmpty()) {
            return;
        }
        try {
            CORSRule corsRule = CORSRule.builder()
                    .allowedOrigins(allowedCorsOrigins)
                    .allowedMethods("GET", "HEAD")
                    .allowedHeaders("*")
                    .exposeHeaders("ETag", "Content-Type", "Content-Length", "Content-Disposition")
                    .maxAgeSeconds(3600)
                    .build();

            s3Client.putBucketCors(PutBucketCorsRequest.builder()
                    .bucket(bucket)
                    .corsConfiguration(CORSConfiguration.builder().corsRules(corsRule).build())
                    .build());
        } catch (Exception ex) {
            log.warn("Не удалось применить CORS-конфигурацию к бакету '{}': {}", bucket, ex.getMessage());
        }
    }

    public FileUploadResponse uploadAttemptFile(UUID attemptId, MultipartFile file) {
        ValidatedFile validated = validateFile(file);
        String storageKey = "attempts/" + attemptId + "/" + UUID.randomUUID() + "-" + validated.safeName();
        return uploadValidatedFile(storageKey, validated);
    }

    public FileUploadResponse uploadCaseMaterial(MultipartFile file) {
        ValidatedFile validated = validateFile(file);
        String storageKey = "cases/materials/" + UUID.randomUUID() + "-" + validated.safeName();
        return uploadValidatedFile(storageKey, validated);
    }

    private FileUploadResponse uploadValidatedFile(String storageKey, ValidatedFile validated) {
        if (shouldAttemptS3()) {
            try {
                ensureBucketExists();
                PutObjectRequest putRequest = PutObjectRequest.builder()
                        .bucket(bucket)
                        .key(storageKey)
                        .contentType(validated.mimeType())
                        .contentLength((long) validated.bytes().length)
                        .build();

                s3Client.putObject(putRequest, RequestBody.fromBytes(validated.bytes()));
                lastS3FailureAt = null;

                String downloadUrl = presignGetUrl(storageKey);
                return new FileUploadResponse(
                        storageKey,
                        validated.originalName(),
                        validated.mimeType(),
                        validated.bytes().length,
                        downloadUrl
                );
            } catch (SdkClientException ex) {
                lastS3FailureAt = Instant.now();
                if (storageMode == StorageMode.S3) {
                    log.error("Ошибка подключения к S3 при загрузке '{}': {}", storageKey, ex.getMessage(), ex);
                    throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                            "S3-хранилище недоступно: " + ex.getMessage());
                }
                log.warn("S3 недоступен при загрузке '{}', сохраняем файл локально: {}", storageKey, ex.getMessage());
            } catch (Exception ex) {
                if (storageMode == StorageMode.S3) {
                    log.error("Ошибка загрузки объекта '{}' в S3: {}", storageKey, ex.getMessage(), ex);
                    throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Не удалось загрузить файл в S3-хранилище");
                }
                lastS3FailureAt = Instant.now();
                log.warn("Сбой S3 при загрузке '{}', переключаемся на локальное хранилище: {}", storageKey, ex.getMessage());
            }
        }

        return saveToLocalStorage(storageKey, validated);
    }

    private FileUploadResponse saveToLocalStorage(String storageKey, ValidatedFile validated) {
        try {
            Path targetPath = resolveLocalPath(storageKey);
            Files.createDirectories(targetPath.getParent());
            Files.write(targetPath, validated.bytes());

            Instant expiresAt = Instant.now().plus(Duration.ofMinutes(presignTtlMinutes));
            String downloadUrl = generateLocalSignedUrl(storageKey, expiresAt);

            return new FileUploadResponse(
                    storageKey,
                    validated.originalName(),
                    validated.mimeType(),
                    validated.bytes().length,
                    downloadUrl
            );
        } catch (IOException ex) {
            log.error("Ошибка записи файла '{}' на локальный диск: {}", storageKey, ex.getMessage(), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Не удалось сохранить файл на диск");
        }
    }

    public FileDownloadUrlResponse generatePresignedDownloadUrl(String storageKey) {
        String normalizedKey = validateStorageKey(storageKey);
        Instant expiresAt = Instant.now().plus(Duration.ofMinutes(presignTtlMinutes));

        Path localFile = resolveLocalPath(normalizedKey);
        if (Files.exists(localFile) && Files.isRegularFile(localFile)) {
            return new FileDownloadUrlResponse(
                    normalizedKey,
                    generateLocalSignedUrl(normalizedKey, expiresAt),
                    expiresAt
            );
        }

        if (storageMode == StorageMode.LOCAL) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Файл не найден в локальном хранилище");
        }

        try {
            ensureBucketExists();
            s3Client.headObject(HeadObjectRequest.builder()
                    .bucket(bucket)
                    .key(normalizedKey)
                    .build());
            lastS3FailureAt = null;

            String downloadUrl = presignGetUrl(normalizedKey);
            return new FileDownloadUrlResponse(normalizedKey, downloadUrl, expiresAt);
        } catch (NoSuchKeyException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Файл не найден в хранилище");
        } catch (S3Exception ex) {
            if (ex.statusCode() == 404) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Файл не найден в хранилище");
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Ошибка обращения к S3-хранилищу");
        } catch (SdkClientException ex) {
            lastS3FailureAt = Instant.now();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "S3-хранилище недоступно, а локальная копия файла отсутствует");
        }
    }

    public LocalFileResource loadLocalFileForSignedDownload(String rawKey, long expiresEpoch, String signature) {
        String normalizedKey = validateStorageKey(rawKey);

        if (signature == null || signature.isBlank()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Отсутствует подпись ссылки");
        }
        if (Instant.now().getEpochSecond() > expiresEpoch) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Срок действия ссылки на скачивание истек");
        }

        String expectedSig = computeHmacHex(normalizedKey + ":" + expiresEpoch);
        boolean valid = MessageDigest.isEqual(
                expectedSig.getBytes(StandardCharsets.UTF_8),
                signature.trim().getBytes(StandardCharsets.UTF_8)
        );
        if (!valid) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Недействительная подпись ссылки");
        }

        Path filePath = resolveLocalPath(normalizedKey);
        if (!Files.exists(filePath) || !Files.isRegularFile(filePath)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Файл не найден");
        }

        String fileName = filePath.getFileName().toString();
        MediaType mediaType = resolveMediaType(filePath, fileName);
        return new LocalFileResource(new FileSystemResource(filePath), mediaType, fileName);
    }

    private boolean shouldAttemptS3() {
        if (storageMode == StorageMode.LOCAL) {
            return false;
        }
        if (storageMode == StorageMode.S3) {
            return true;
        }
        if (lastS3FailureAt == null) {
            return true;
        }
        return Duration.between(lastS3FailureAt, Instant.now()).compareTo(S3_RETRY_COOLDOWN) > 0;
    }

    private Path resolveLocalPath(String normalizedKey) {
        Path resolved = localStorageRoot.resolve(normalizedKey).normalize();
        if (!resolved.startsWith(localStorageRoot)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Некорректный путь к файлу");
        }
        return resolved;
    }

    private String generateLocalSignedUrl(String storageKey, Instant expiresAt) {
        long expiresEpoch = expiresAt.getEpochSecond();
        String sig = computeHmacHex(storageKey + ":" + expiresEpoch);
        return apiBaseUrl + "/files/local?key=" + URLEncoder.encode(storageKey, StandardCharsets.UTF_8)
                + "&expires=" + expiresEpoch
                + "&sig=" + sig;
    }

    private String computeHmacHex(String payload) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(signingKeyBytes, "HmacSHA256"));
            byte[] raw = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(raw);
        } catch (Exception ex) {
            throw new IllegalStateException("Ошибка вычисления HMAC-подписи", ex);
        }
    }

    private MediaType resolveMediaType(Path filePath, String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".csv")) return MediaType.parseMediaType("text/csv");
        if (lower.endsWith(".xlsx")) return MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        if (lower.endsWith(".docx")) return MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
        if (lower.endsWith(".pptx")) return MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.presentationml.presentation");
        if (lower.endsWith(".pdf")) return MediaType.APPLICATION_PDF;
        if (lower.endsWith(".png")) return MediaType.IMAGE_PNG;
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return MediaType.IMAGE_JPEG;
        if (lower.endsWith(".txt")) return MediaType.TEXT_PLAIN;
        if (lower.endsWith(".zip")) return MediaType.parseMediaType("application/zip");
        try {
            String probed = Files.probeContentType(filePath);
            if (probed != null && !probed.isBlank()) {
                return MediaType.parseMediaType(probed);
            }
        } catch (Exception ignored) {}
        return MediaType.APPLICATION_OCTET_STREAM;
    }

    private String presignGetUrl(String storageKey) {
        GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                .bucket(bucket)
                .key(storageKey)
                .build();

        GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                .signatureDuration(Duration.ofMinutes(presignTtlMinutes))
                .getObjectRequest(getObjectRequest)
                .build();

        PresignedGetObjectRequest presigned = s3Presigner.presignGetObject(presignRequest);
        return presigned.url().toString();
    }

    public String validateStorageKey(String rawKey) {
        if (rawKey == null || rawKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Не указан ключ файла (key)");
        }
        String key = rawKey.trim();
        if (key.startsWith("/") || key.contains("\\") || key.contains("..") || key.indexOf('\0') >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Некорректный ключ файла");
        }
        return key;
    }

    private ValidatedFile validateFile(MultipartFile file) {
        if (file == null || file.isEmpty() || file.getSize() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Нельзя загрузить пустой файл");
        }

        if (file.getSize() > MAX_FILE_SIZE) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Превышен максимальный лимит размера файла (20 МБ)");
        }

        String originalName = file.getOriginalFilename() != null && !file.getOriginalFilename().isBlank()
                ? file.getOriginalFilename().trim()
                : "file";
        String safeName = sanitizeFileName(originalName);
        String ext = extractExtension(safeName);

        if (FORBIDDEN_EXTENSIONS.contains(ext)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Загрузка файлов с расширением " + ext + " запрещена");
        }

        String rawMime = file.getContentType();
        String normalizedMime = rawMime != null
                ? rawMime.split(";")[0].trim().toLowerCase(Locale.ROOT)
                : "";

        if ("application/vnd.ms-excel".equals(normalizedMime) && ".csv".equals(ext)) {
            normalizedMime = "text/csv";
        }

        if (!ALLOWED_MIME_TYPES.contains(normalizedMime)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Недопустимый MIME-тип файла: " + rawMime);
        }

        try {
            byte[] bytes = file.getBytes();
            if (bytes.length == 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Нельзя загрузить пустой файл");
            }
            if (bytes.length > MAX_FILE_SIZE) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Превышен максимальный лимит размера файла (20 МБ)");
            }
            return new ValidatedFile(originalName, safeName, normalizedMime, bytes);
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Не удалось прочитать содержимое файла");
        }
    }

    private String sanitizeFileName(String rawName) {
        String unified = rawName.replace('\\', '/');
        int lastSlash = unified.lastIndexOf('/');
        String baseName = lastSlash >= 0 ? unified.substring(lastSlash + 1) : unified;

        baseName = baseName.replace("\0", "").replace("..", "");
        String cleaned = baseName.replaceAll("[^a-zA-Z0-9а-яА-ЯёЁ._-]", "_")
                .replaceAll("_+", "_")
                .replaceAll("^\\.+", "");

        if (cleaned.isBlank()) {
            return "file";
        }

        if (cleaned.length() <= MAX_FILENAME_LENGTH) {
            return cleaned;
        }

        String ext = extractExtension(cleaned);
        int maxBaseLen = Math.max(16, MAX_FILENAME_LENGTH - ext.length());
        String baseWithoutExt = ext.isEmpty() ? cleaned : cleaned.substring(0, cleaned.length() - ext.length());
        if (baseWithoutExt.length() > maxBaseLen) {
            baseWithoutExt = baseWithoutExt.substring(0, maxBaseLen);
        }
        return baseWithoutExt + ext;
    }

    private String extractExtension(String fileName) {
        int dotIdx = fileName.lastIndexOf('.');
        if (dotIdx <= 0 || dotIdx == fileName.length() - 1) {
            return "";
        }
        return fileName.substring(dotIdx).toLowerCase(Locale.ROOT);
    }

    private enum StorageMode {
        AUTO,
        S3,
        LOCAL;

        static StorageMode from(String raw) {
            if (raw == null || raw.isBlank()) return AUTO;
            return switch (raw.trim().toLowerCase(Locale.ROOT)) {
                case "s3" -> S3;
                case "local" -> LOCAL;
                default -> AUTO;
            };
        }
    }

    private record ValidatedFile(
            String originalName,
            String safeName,
            String mimeType,
            byte[] bytes
    ) {}

    public record LocalFileResource(
            Resource resource,
            MediaType mediaType,
            String fileName
    ) {}
}