package com.platform.api.dto;

import com.platform.api.entity.PaymentType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.UUID;

public record CreatePaymentRequest(
        @NotNull PaymentType paymentType,
        @NotNull @DecimalMin("1.00") BigDecimal amount,
        UUID attemptId
) {}