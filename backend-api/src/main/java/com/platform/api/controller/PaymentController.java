package com.platform.api.controller;

import com.platform.api.dto.CreatePaymentRequest;
import com.platform.api.dto.PaymentDto;
import com.platform.api.entity.Payment;
import com.platform.api.entity.User;
import com.platform.api.event.AuditEvent;
import com.platform.api.repository.PaymentRepository;
import com.platform.api.repository.UserRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@Tag(name = "Payments", description = "История платежей и оплата подписки / проверки кейса")
@RestController
@RequestMapping("/api/v1/me/payments")
public class PaymentController {

    private final PaymentRepository paymentRepository;
    private final UserRepository userRepository;
    private final ApplicationEventPublisher eventPublisher;

    public PaymentController(
            PaymentRepository paymentRepository,
            UserRepository userRepository,
            ApplicationEventPublisher eventPublisher
    ) {
        this.paymentRepository = paymentRepository;
        this.userRepository = userRepository;
        this.eventPublisher = eventPublisher;
    }

    @Operation(summary = "Получить свои платежи")
    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<List<PaymentDto>> getMyPayments(Authentication authentication) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        var items = paymentRepository.findByUserIdOrderByPaidAtDesc(userId).stream()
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
        return ResponseEntity.ok(items);
    }

    @Operation(summary = "Создать тестовый платеж (подписка или разовая проверка)")
    @PostMapping
    @Transactional
    public ResponseEntity<PaymentDto> createPayment(
            @Valid @RequestBody CreatePaymentRequest req,
            Authentication authentication
    ) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));

        Payment payment = new Payment(user, req.amount(), req.paymentType(), req.attemptId());
        paymentRepository.save(payment);

        eventPublisher.publishEvent(new AuditEvent(
                userId,
                "CREATE_PAYMENT",
                "Payment",
                payment.getId().toString(),
                "Платеж на сумму " + payment.getAmount() + " " + payment.getCurrency() + " (" + payment.getPaymentType() + ")"
        ));

        return ResponseEntity.status(HttpStatus.CREATED).body(new PaymentDto(
                payment.getId(),
                user.getId(),
                user.getEmail(),
                payment.getAmount(),
                payment.getCurrency(),
                payment.getPaymentType(),
                payment.getStatus(),
                payment.getAttemptId(),
                payment.getPaidAt()
        ));
    }
}