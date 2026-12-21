package com.platform.api.dto;

import java.time.Instant;

public record FileDownloadUrlResponse(
        String storageKey,
        String downloadUrl,
        Instant expiresAt
) {}