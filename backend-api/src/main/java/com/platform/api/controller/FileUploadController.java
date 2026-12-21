package com.platform.api.controller;

import com.platform.api.dto.FileDownloadUrlResponse;
import com.platform.api.dto.FileUploadResponse;
import com.platform.api.entity.Attempt;
import com.platform.api.entity.ExpertTicketStatus;
import com.platform.api.entity.ReviewTicket;
import com.platform.api.repository.AttemptRepository;
import com.platform.api.repository.ReviewTicketRepository;
import com.platform.api.service.FileStorageService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

@Tag(name = "Files", description = "Загрузка и скачивание файлов (S3 или локальный fallback)")
@RestController
@RequestMapping("/api/v1/files")
public class FileUploadController {

    private final FileStorageService fileStorageService;
    private final AttemptRepository attemptRepository;
    private final ReviewTicketRepository ticketRepository;

    public FileUploadController(
            FileStorageService fileStorageService,
            AttemptRepository attemptRepository,
            ReviewTicketRepository ticketRepository
    ) {
        this.fileStorageService = fileStorageService;
        this.attemptRepository = attemptRepository;
        this.ticketRepository = ticketRepository;
    }

    @Operation(summary = "Загрузить файл решения или материал кейса")
    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<FileUploadResponse> uploadFile(
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "attemptId", required = false) UUID attemptId,
            @RequestParam(value = "scope", required = false, defaultValue = "ATTEMPT") String scope,
            Authentication authentication
    ) {
        UUID currentUserId = UUID.fromString((String) authentication.getPrincipal());

        if ("CASE_MATERIAL".equalsIgnoreCase(scope)) {
            if (!isStaff(authentication)) {
                throw new ResponseStatusException(
                        HttpStatus.FORBIDDEN,
                        "Загружать материалы кейсов могут только пользователи с ролью EXPERT или ADMIN"
                );
            }
            FileUploadResponse uploaded = fileStorageService.uploadCaseMaterial(file);
            return ResponseEntity.status(HttpStatus.CREATED).body(uploaded);
        }

        if (!"ATTEMPT".equalsIgnoreCase(scope)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Недопустимое значение scope: " + scope);
        }

        if (attemptId == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Для загрузки файла решения необходимо передать attemptId"
            );
        }

        Attempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Попытка не найдена"));

        if (!attempt.getUser().getId().equals(currentUserId)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Вы не являетесь владельцем этой попытки"
            );
        }

        FileUploadResponse uploaded = fileStorageService.uploadAttemptFile(attemptId, file);
        return ResponseEntity.status(HttpStatus.CREATED).body(uploaded);
    }

    @Operation(summary = "Получить свежую 15-минутную подписанную ссылку для скачивания файла")
    @GetMapping("/download-url")
    public ResponseEntity<FileDownloadUrlResponse> getDownloadUrl(
            @RequestParam("key") String key,
            Authentication authentication
    ) {
        UUID currentUserId = UUID.fromString((String) authentication.getPrincipal());
        String normalizedKey = fileStorageService.validateStorageKey(key);

        if (normalizedKey.startsWith("cases/materials/")) {
            return ResponseEntity.ok(fileStorageService.generatePresignedDownloadUrl(normalizedKey));
        }

        if (normalizedKey.startsWith("attempts/")) {
            String[] parts = normalizedKey.split("/", 3);
            if (parts.length < 3 || parts[2].isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Некорректный формат ключа попытки");
            }

            UUID attemptId;
            try {
                attemptId = UUID.fromString(parts[1]);
            } catch (IllegalArgumentException ex) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Некорректный UUID попытки в ключе файла");
            }

            Attempt attempt = attemptRepository.findById(attemptId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Попытка не найдена"));

            boolean isOwner = attempt.getUser().getId().equals(currentUserId);
            boolean isAdmin = hasRole(authentication, "ROLE_ADMIN");
            boolean isExpert = hasRole(authentication, "ROLE_EXPERT");

            if (!isOwner && !isAdmin) {
                if (!isExpert) {
                    throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Нет доступа к файлам этой попытки");
                }
                ReviewTicket ticket = ticketRepository.findByAttemptId(attemptId).orElse(null);
                boolean expertAllowed = ticket != null && (
                        ticket.getStatus() == ExpertTicketStatus.QUEUED
                                || (ticket.getAssignedExpert() != null
                                && ticket.getAssignedExpert().getId().equals(currentUserId))
                );
                if (!expertAllowed) {
                    throw new ResponseStatusException(
                            HttpStatus.FORBIDDEN,
                            "Доступ к файлу имеет только владелец, проверяющий эксперт или администратор"
                    );
                }
            }

            return ResponseEntity.ok(fileStorageService.generatePresignedDownloadUrl(normalizedKey));
        }

        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Доступ к указанному префиксу хранилища запрещен");
    }

    @Operation(summary = "Скачать файл из локального хранилища по подписанной ссылке")
    @GetMapping("/local")
    public ResponseEntity<Resource> downloadLocalFile(
            @RequestParam("key") String key,
            @RequestParam("expires") long expires,
            @RequestParam("sig") String sig
    ) {
        FileStorageService.LocalFileResource fileRes =
                fileStorageService.loadLocalFileForSignedDownload(key, expires, sig);

        ContentDisposition disposition = ContentDisposition.inline()
                .filename(fileRes.fileName(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .contentType(fileRes.mediaType())
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(fileRes.resource());
    }

    private boolean isStaff(Authentication authentication) {
        return hasRole(authentication, "ROLE_EXPERT") || hasRole(authentication, "ROLE_ADMIN");
    }

    private boolean hasRole(Authentication authentication, String role) {
        return authentication != null && authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals(role));
    }
}