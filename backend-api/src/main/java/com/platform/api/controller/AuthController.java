package com.platform.api.controller;

import com.platform.api.dto.*;
import com.platform.api.entity.*;
import com.platform.api.event.AuditEvent;
import com.platform.api.repository.AttemptRepository;
import com.platform.api.repository.ReviewTicketRepository;
import com.platform.api.repository.UserActivityDayRepository;
import com.platform.api.repository.UserRepository;
import com.platform.api.security.JwtService;
import com.platform.api.service.UserActivityService;
import io.jsonwebtoken.Claims;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;

@Tag(name = "Authentication", description = "Регистрация, вход, обновление токена, профиль и аналитика")
@RestController
@RequestMapping("/api/v1")
public class AuthController {

    private static final String REFRESH_COOKIE_NAME = "refresh_token";
    private static final String REFRESH_COOKIE_PATH = "/api/v1/auth";

    private final UserRepository userRepository;
    private final AttemptRepository attemptRepository;
    private final ReviewTicketRepository ticketRepository;
    private final UserActivityDayRepository activityDayRepository;
    private final UserActivityService userActivityService;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final ApplicationEventPublisher eventPublisher;
    private final boolean cookieSecure;

    public AuthController(
            UserRepository userRepository,
            AttemptRepository attemptRepository,
            ReviewTicketRepository ticketRepository,
            UserActivityDayRepository activityDayRepository,
            UserActivityService userActivityService,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            ApplicationEventPublisher eventPublisher,
            @Value("${app.cookie.secure:false}") boolean cookieSecure
    ) {
        this.userRepository = userRepository;
        this.attemptRepository = attemptRepository;
        this.ticketRepository = ticketRepository;
        this.activityDayRepository = activityDayRepository;
        this.userActivityService = userActivityService;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.eventPublisher = eventPublisher;
        this.cookieSecure = cookieSecure;
    }

    @Operation(summary = "Регистрация нового пользователя (всегда с ролью CLIENT)")
    @PostMapping("/auth/register")
    @Transactional
    public ResponseEntity<AuthResponse> register(
            @Valid @RequestBody RegisterRequest req,
            HttpServletResponse httpResponse
    ) {
        String normalizedEmail = req.email().trim().toLowerCase(Locale.ROOT);
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Пользователь с таким email уже существует");
        }

        String firstName = req.firstName() != null && !req.firstName().isBlank() ? req.firstName().trim() : null;
        String lastName = req.lastName() != null && !req.lastName().isBlank() ? req.lastName().trim() : null;

        User user = new User(normalizedEmail, passwordEncoder.encode(req.password()), Role.CLIENT, firstName, lastName);
        userRepository.save(user);

        userActivityService.recordActivity(user.getId(), false, false);

        String access = jwtService.generateAccessToken(user.getId(), user.getEmail(), user.getRole().name());
        String refresh = jwtService.generateRefreshToken(user.getId(), user.getTokenVersion());
        setRefreshCookie(httpResponse, refresh);

        eventPublisher.publishEvent(new AuditEvent(
                user.getId(),
                "REGISTER",
                "User",
                user.getId().toString(),
                "Успешная регистрация аккаунта с ролью CLIENT"
        ));

        return ResponseEntity.status(HttpStatus.CREATED).body(AuthResponse.of(user, access, refresh));
    }

    @Operation(summary = "Авторизация и получение пары токенов вместе с профилем")
    @PostMapping("/auth/login")
    @Transactional
    public ResponseEntity<AuthResponse> login(
            @Valid @RequestBody LoginRequest req,
            HttpServletResponse httpResponse
    ) {
        String normalizedEmail = req.email().trim().toLowerCase(Locale.ROOT);
        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Неверный email или пароль"));

        if (user.isBlocked()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Ваш аккаунт заблокирован администратором");
        }

        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Неверный email или пароль");
        }

        userActivityService.recordActivity(user.getId(), false, false);

        String access = jwtService.generateAccessToken(user.getId(), user.getEmail(), user.getRole().name());
        String refresh = jwtService.generateRefreshToken(user.getId(), user.getTokenVersion());
        setRefreshCookie(httpResponse, refresh);

        eventPublisher.publishEvent(new AuditEvent(
                user.getId(),
                "LOGIN",
                "User",
                user.getId().toString(),
                "Успешная аутентификация в системе"
        ));

        return ResponseEntity.ok(AuthResponse.of(user, access, refresh));
    }

    @Operation(summary = "Обновление access-токена по refresh-токену из cookie или тела запроса")
    @PostMapping("/auth/refresh")
    @Transactional
    public ResponseEntity<AuthResponse> refresh(
            @RequestBody(required = false) RefreshTokenRequest req,
            @CookieValue(name = REFRESH_COOKIE_NAME, required = false) String cookieRefreshToken,
            HttpServletResponse httpResponse
    ) {
        String refreshToken = (cookieRefreshToken != null && !cookieRefreshToken.isBlank())
                ? cookieRefreshToken
                : (req != null ? req.refreshToken() : null);

        if (refreshToken == null || refreshToken.isBlank() || !jwtService.isRefreshTokenValid(refreshToken)) {
            clearRefreshCookie(httpResponse);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Недействительный или просроченный refresh токен");
        }

        Claims claims = jwtService.extractClaims(refreshToken);
        UUID userId = UUID.fromString(claims.getSubject());
        long tokenVersion = jwtService.extractTokenVersion(claims);

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));

        if (user.isBlocked()) {
            clearRefreshCookie(httpResponse);
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Аккаунт заблокирован");
        }

        if (user.getTokenVersion() != tokenVersion) {
            clearRefreshCookie(httpResponse);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Сессия была завершена. Войдите повторно.");
        }

        String newAccess = jwtService.generateAccessToken(user.getId(), user.getEmail(), user.getRole().name());
        String newRefresh = jwtService.generateRefreshToken(user.getId(), user.getTokenVersion());
        setRefreshCookie(httpResponse, newRefresh);

        return ResponseEntity.ok(AuthResponse.of(user, newAccess, newRefresh));
    }

    @Operation(summary = "Выход из системы с отзывом refresh-токенов и очисткой cookie")
    @PostMapping("/auth/logout")
    @Transactional
    public ResponseEntity<Map<String, String>> logout(
            Authentication authentication,
            @CookieValue(name = REFRESH_COOKIE_NAME, required = false) String cookieRefreshToken,
            HttpServletResponse httpResponse
    ) {
        UUID userId = null;

        if (authentication != null && authentication.getPrincipal() instanceof String principal) {
            try {
                userId = UUID.fromString(principal);
            } catch (IllegalArgumentException ignored) {}
        } else if (cookieRefreshToken != null && jwtService.isRefreshTokenValid(cookieRefreshToken)) {
            try {
                userId = UUID.fromString(jwtService.extractClaims(cookieRefreshToken).getSubject());
            } catch (IllegalArgumentException ignored) {}
        }

        if (userId != null) {
            UUID finalUserId = userId;
            userRepository.findById(finalUserId).ifPresent(user -> {
                user.incrementTokenVersion();
                userRepository.save(user);
            });

            eventPublisher.publishEvent(new AuditEvent(
                    userId,
                    "LOGOUT",
                    "User",
                    userId.toString(),
                    "Пользователь вышел из системы"
            ));
        }

        clearRefreshCookie(httpResponse);
        return ResponseEntity.ok(Map.of("message", "Сессия успешно завершена"));
    }

    @Operation(summary = "Получить профиль текущего пользователя")
    @GetMapping("/me")
    @Transactional
    public ResponseEntity<UserResponse> getCurrentUser(Authentication authentication) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));

        userActivityService.recordActivity(userId, false, false);
        return ResponseEntity.ok(UserResponse.from(user));
    }

    @Operation(summary = "Частичное обновление профиля текущего пользователя (PATCH /me)")
    @PatchMapping("/me")
    @Transactional
    public ResponseEntity<UserResponse> updateCurrentUser(
            @Valid @RequestBody UpdateProfileRequest req,
            Authentication authentication
    ) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));

        if (req.email() != null && !req.email().isBlank()) {
            String normalizedEmail = req.email().trim().toLowerCase(Locale.ROOT);
            if (!normalizedEmail.equalsIgnoreCase(user.getEmail())) {
                if (userRepository.existsByEmail(normalizedEmail)) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Пользователь с таким email уже существует");
                }
                user.setEmail(normalizedEmail);
            }
        }

        if (req.firstName() != null) {
            user.setFirstName(req.firstName().isBlank() ? null : req.firstName().trim());
        }
        if (req.lastName() != null) {
            user.setLastName(req.lastName().isBlank() ? null : req.lastName().trim());
        }
        if (req.headline() != null) {
            user.setHeadline(req.headline().isBlank() ? "Начинающий специалист" : req.headline().trim());
        }

        userRepository.save(user);
        userActivityService.recordActivity(userId, false, false);

        eventPublisher.publishEvent(new AuditEvent(
                userId,
                "UPDATE_PROFILE",
                "User",
                userId.toString(),
                "Пользователь обновил данные профиля"
        ));

        return ResponseEntity.ok(UserResponse.from(user));
    }

    @Operation(summary = "Получить статистику, streak-аналитику и сводку активности текущего пользователя")
    @GetMapping("/me/stats")
    @Transactional
    public ResponseEntity<UserStatsResponse> getMyStats(Authentication authentication) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        if (!userRepository.existsById(userId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден");
        }

        userActivityService.recordActivity(userId, false, false);

        List<Attempt> attempts = attemptRepository.findByUserIdOrderByUpdatedAtDesc(userId);
        int totalAttempts = attempts.size();
        int completedCount = (int) attempts.stream()
                .filter(a -> a.getStatus() == AttemptStatus.COMPLETED)
                .count();
        int activeAttemptsCount = totalAttempts - completedCount;
        int completionRate = totalAttempts > 0 ? Math.round((completedCount * 100.0f) / totalAttempts) : 0;

        List<Integer> scores = attempts.stream()
                .map(Attempt::getScore)
                .filter(Objects::nonNull)
                .toList();

        Double averageScore = scores.isEmpty()
                ? null
                : Math.round(scores.stream().mapToInt(Integer::intValue).average().orElse(0.0) * 10.0) / 10.0;
        Integer bestScore = scores.isEmpty()
                ? null
                : scores.stream().mapToInt(Integer::intValue).max().orElse(0);

        List<ReviewTicket> tickets = attempts.isEmpty()
                ? List.of()
                : ticketRepository.findByAttemptIdIn(attempts.stream().map(Attempt::getId).toList());

        int expertReviewsCount = (int) tickets.stream()
                .filter(t -> t.getExpertFeedback() != null && !t.getExpertFeedback().isBlank())
                .count();
        int questionsAskedCount = tickets.stream()
                .mapToInt(ReviewTicket::getQuestionsCount)
                .sum();

        Map<String, List<Attempt>> byCategory = attempts.stream()
                .collect(Collectors.groupingBy(a -> a.getTargetCase().getCategory()));

        List<UserStatsResponse.CategoryStatDto> categoryStats = byCategory.entrySet().stream()
                .map(entry -> {
                    List<Attempt> catAttempts = entry.getValue();
                    int catCompleted = (int) catAttempts.stream()
                            .filter(a -> a.getStatus() == AttemptStatus.COMPLETED)
                            .count();
                    List<Integer> catScores = catAttempts.stream()
                            .map(Attempt::getScore)
                            .filter(Objects::nonNull)
                            .toList();
                    Double catAvg = catScores.isEmpty()
                            ? null
                            : Math.round(catScores.stream().mapToInt(Integer::intValue).average().orElse(0.0) * 10.0) / 10.0;
                    return new UserStatsResponse.CategoryStatDto(entry.getKey(), catAttempts.size(), catCompleted, catAvg);
                })
                .sorted(Comparator.comparingInt(UserStatsResponse.CategoryStatDto::totalAttempts).reversed())
                .toList();

        UserActivityService.StreakSummary streaks = userActivityService.calculateStreaks(userId);

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate startDate = today.minusDays(13);
        Map<LocalDate, UserActivityDay> dayMap = activityDayRepository
                .findByUserIdAndActivityDateGreaterThanEqualOrderByActivityDateAsc(userId, startDate)
                .stream()
                .collect(Collectors.toMap(UserActivityDay::getActivityDate, d -> d));

        List<UserStatsResponse.ActivityDayDto> recentActivity = new ArrayList<>();
        for (int i = 0; i < 14; i++) {
            LocalDate date = startDate.plusDays(i);
            UserActivityDay day = dayMap.get(date);
            recentActivity.add(new UserStatsResponse.ActivityDayDto(
                    date,
                    day != null ? day.getActionsCount() : 0,
                    day != null ? day.getCasesOpened() : 0,
                    day != null ? day.getSolutionsSubmitted() : 0
            ));
        }

        return ResponseEntity.ok(new UserStatsResponse(
                totalAttempts,
                activeAttemptsCount,
                completedCount,
                completionRate,
                averageScore,
                bestScore,
                streaks.currentStreakDays(),
                streaks.longestStreakDays(),
                streaks.totalActiveDays(),
                streaks.lastActiveDate(),
                expertReviewsCount,
                questionsAskedCount,
                categoryStats,
                recentActivity
        ));
    }

    private void setRefreshCookie(HttpServletResponse response, String refreshToken) {
        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, refreshToken)
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(REFRESH_COOKIE_PATH)
                .maxAge(Duration.ofMillis(jwtService.getRefreshExpirationMs()))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    private void clearRefreshCookie(HttpServletResponse response) {
        ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, "")
                .httpOnly(true)
                .secure(cookieSecure)
                .sameSite("Lax")
                .path(REFRESH_COOKIE_PATH)
                .maxAge(0)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }
}