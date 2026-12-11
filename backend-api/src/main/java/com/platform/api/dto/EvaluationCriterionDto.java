package com.platform.api.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record EvaluationCriterionDto(
        @NotBlank String title,
        @Min(1) int maxPoints,
        String description
) {}