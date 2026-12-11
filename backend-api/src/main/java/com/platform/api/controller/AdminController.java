package com.platform.api.controller;

import com.platform.api.dto.AttemptStageHistoryDto;
import com.platform.api.dto.BlockUserRequest;
import com.platform.api.dto.PageResponse;
import com.platform.api.dto.PaymentDto;
import com.platform.api.dto.RoleChangeRequest;
import com.platform.api.dto.UserResponse;
import com.platform.api.entity.AttemptStageHistory;
import com.platform.api.entity.AuditLog;
import com.platform.api.entity.Payment;
import com.platform.api.entity.User;
import com.platform.api.event.AuditEvent;
import com.platform.api.repository.AttemptStageHistoryRepository;
import com.platform.api.repository.AuditLogRepository;
import com.platform.api.repository.PaymentRepository;
import com.platform.api.repository.UserRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@Tag(name = "Admin", description = "Управление пользователями, витрины данных и аудит (только ADMIN)")
@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {

    private final UserRepository userRepository;
    private final AuditLogRepository auditLogRepository;
    private final AttemptStageHistoryRepository stageHistoryRepository;
    private final PaymentRepository paymentRepository;
    private final ApplicationEventPublisher eventPublisher;

    public AdminController(
            UserRepository userRepository,
            AuditLogRepository auditLogRepository,
            AttemptStageHistoryRepository stageHistoryRepository,
            PaymentRepository paymentRepository,
            ApplicationEventPublisher eventPublisher
    ) {
        this.userRepository = userRepository;
        this.auditLogRepository = auditLogRepository;
        this.stageHistoryRepository = stageHistoryRepository;
        this.paymentRepository = paymentRepository;
        this.eventPublisher = eventPublisher;
    }

    @Operation(summary = "Получить список пользователей (GET /admin/users)")
    @GetMapping("/users")
    @Transactional(readOnly = true)
    public ResponseEntity<PageResponse<UserResponse>> getUsers(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int limit
    ) {
        int pageIndex = Math.max(0, page - 1);
        Pageable pageable = PageRequest.of(pageIndex, limit, Sort.by("createdAt").descending());

        Page<User> usersPage = userRepository.findAll(pageable);
        var items = usersPage.getContent().stream()
                .map(UserResponse::from)
                .toList();

        return ResponseEntity.ok(new PageResponse<>(items, usersPage.getTotalElements(), page, limit));
    }

    @Operation(summary = "Сменить роль пользователя (PATCH /admin/users/{id}/role)")
    @PatchMapping("/users/{id}/role")
    @Transactional
    public ResponseEntity<UserResponse> changeUserRole(
            @PathVariable UUID id,
            @Valid @RequestBody RoleChangeRequest req,
            Authentication authentication
    ) {
        UUID actorId = UUID.fromString((String) authentication.getPrincipal());
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));

        String oldRole = user.getRole().name();
        user.setRole(req.role());
        userRepository.save(user);

        eventPublisher.publishEvent(new AuditEvent(
                actorId,
                "CHANGE_ROLE",
                "User",
                user.getId().toString(),
                "Роль изменена с " + oldRole + " на " + req.role()
        ));

        return ResponseEntity.ok(UserResponse.from(user));
    }

    @Operation(summary = "Заблокировать/разблокировать пользователя (PATCH /admin/users/{id}/block)")
    @PatchMapping("/users/{id}/block")
    @Transactional
    public ResponseEntity<UserResponse> toggleUserBlock(
            @PathVariable UUID id,
            @Valid @RequestBody BlockUserRequest req,
            Authentication authentication
    ) {
        UUID actorId = UUID.fromString((String) authentication.getPrincipal());
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Пользователь не найден"));

        user.setBlocked(req.blocked());
        userRepository.save(user);

        eventPublisher.publishEvent(new AuditEvent(
                actorId,
                req.blocked() ? "BLOCK_USER" : "UNBLOCK_USER",
                "User",
                user.getId().toString(),
                "Статус блокировки: " + req.blocked()
        ));

        return ResponseEntity.ok(UserResponse.from(user));
    }

    @Operation(summary = "Просмотреть системный журнал аудита (GET /admin/audit-logs)")
    @GetMapping("/audit-logs")
    @Transactional(readOnly = true)
    public ResponseEntity<PageResponse<AuditLog>> getAuditLogs(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int limit
    ) {
        int pageIndex = Math.max(0, page - 1);
        Pageable pageable = PageRequest.of(pageIndex, limit);

        Page<AuditLog> logPage = auditLogRepository.findAllByOrderByCreatedAtDesc(pageable);
        return ResponseEntity.ok(new PageResponse<>(logPage.getContent(), logPage.getTotalElements(), page, limit));
    }

    @Operation(summary = "Витрина SCD Type 2 переходов этапов кейсов (GET /admin/analytics/stages)")
    @GetMapping("/analytics/stages")
    @Transactional(readOnly = true)
    public ResponseEntity<PageResponse<AttemptStageHistoryDto>> getStageHistory(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int limit
    ) {
        int pageIndex = Math.max(0, page - 1);
        Pageable pageable = PageRequest.of(pageIndex, limit);

        Page<AttemptStageHistory> historyPage = stageHistoryRepository.findAllByOrderByValidFromDttmDesc(pageable);
        var items = historyPage.getContent().stream()
                .map(h -> new AttemptStageHistoryDto(
                        h.getId(),
                        h.getAttemptId(),
                        h.getCaseId(),
                        h.getUserId(),
                        h.getExpertId(),
                        h.getStage(),
                        h.getValidFromDttm(),
                        h.getValidToDttm()
                ))
                .toList();

        return ResponseEntity.ok(new PageResponse<>(items, historyPage.getTotalElements(), page, limit));
    }

    @Operation(summary = "Витрина платежей пользователей (GET /admin/payments)")
    @GetMapping("/payments")
    @Transactional(readOnly = true)
    public ResponseEntity<PageResponse<PaymentDto>> getAllPayments(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int limit
    ) {
        int pageIndex = Math.max(0, page - 1);
        Pageable pageable = PageRequest.of(pageIndex, limit);

        Page<Payment> paymentPage = paymentRepository.findAllByOrderByPaidAtDesc(pageable);
        var items = paymentPage.getContent().stream()
                .map(p -> new PaymentDto(
                        p.getId(),
                        p.getUser().getId(),
                        p.getUser().getEmail(),
                        p.getAmount(),
                        p.getCurrency(),
                        p.getPaymentType(),
                        p.getStatus(),
                        p.getAttemptId(),
                        p.getPaidAt()
                ))
                .toList();

        return ResponseEntity.ok(new PageResponse<>(items, paymentPage.getTotalElements(), page, limit));
    }
}