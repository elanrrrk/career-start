package com.platform.api.dto;

import java.time.LocalDate;
import java.util.List;

public record UserStatsResponse(
        int totalAttempts,
        int activeAttemptsCount,
        int completedCount,
        int completionRate,
        Double averageScore,
        Integer bestScore,
        int currentStreakDays,
        int longestStreakDays,
        int totalActiveDays,
        LocalDate lastActiveDate,
        int expertReviewsCount,
        int questionsAskedCount,
        List<CategoryStatDto> categoryStats,
        List<ActivityDayDto> recentActivity
) {
    public record CategoryStatDto(
            String category,
            int totalAttempts,
            int completedAttempts,
            Double averageScore
    ) {}

    public record ActivityDayDto(
            LocalDate date,
            int actionsCount,
            int casesOpened,
            int solutionsSubmitted
    ) {}
}