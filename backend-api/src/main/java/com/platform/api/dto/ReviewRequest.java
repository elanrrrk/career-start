package com.platform.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record ReviewRequest(
    @NotNull @Min(0) @Max(100) Integer score,
    String feedback,
    String criteriaScoresJson
) {
    public ReviewRequest(Integer score, String feedback) {
        this(score, feedback, null);
    }
}