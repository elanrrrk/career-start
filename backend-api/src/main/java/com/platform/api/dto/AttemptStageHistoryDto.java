package com.platform.api.dto;

import com.platform.api.entity.AttemptStatus;
import java.time.Instant;
import java.util.UUID;

public record AttemptStageHistoryDto(
        UUID id,
        UUID attemptId,
        UUID caseId,
        UUID userId,
        UUID expertId,
        AttemptStatus stage,
        Instant validFromDttm,
        Instant validToDttm
) {}