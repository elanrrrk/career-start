package com.platform.api.dto;

import jakarta.validation.constraints.NotBlank;

public record CaseMaterialDto(
        @NotBlank String title,
        @NotBlank String type,
        @NotBlank String url,
        String description
) {}