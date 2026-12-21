package com.platform.api.dto;

public record FileUploadResponse(
        String storageKey,
        String originalName,
        String mimeType,
        long sizeBytes,
        String downloadUrl
) {}