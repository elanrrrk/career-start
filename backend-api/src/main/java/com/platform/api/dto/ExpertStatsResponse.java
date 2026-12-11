package com.platform.api.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ExpertStatsResponse(
        int completedReviewsCount,
        int activeChatsCount,
        int closedChatsCount,
        int queuedTicketsCount,
        BigDecimal totalEarnings,
        Double averageRating,
        int ratingsCount,
        List<RatingItemDto> recentRatings
) {
    public record RatingItemDto(
            UUID id,
            String caseTitle,
            int score,
            String comment,
            Instant createdAt
    ) {}
}