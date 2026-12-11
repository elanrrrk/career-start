package com.platform.api.dto;

import com.platform.api.entity.PaymentStatus;
import com.platform.api.entity.PaymentType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record PaymentDto(
        UUID id,
        UUID userId,
        String userEmail,
        BigDecimal amount,
        String currency,
        PaymentType paymentType,
        PaymentStatus status,
        UUID attemptId,
        Instant paidAt
) {}