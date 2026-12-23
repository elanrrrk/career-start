package com.platform.api.dto;

import com.platform.api.entity.AnswerFormat;
import com.platform.api.entity.CaseDifficulty;

import java.util.List;
import java.util.UUID;

public record RoadmapResponse(
        String slug,
        String title,
        String description,
        List<RoadmapLevelDto> levels,
        List<RoadmapGroupDto> groups,
        List<RoadmapSkillDto> skills
) {
    public record RoadmapSummaryDto(
            String slug,
            String title,
            String description,
            int levelsCount,
            int skillsCount
    ) {}

    public record RoadmapLevelDto(
            String id,
            int order,
            String name,
            String caseKindLabel,
            String timeRange,
            CaseDifficulty recommendedDifficulty,
            String colorToken
    ) {}

    public record RoadmapGroupDto(
            String id,
            String name
    ) {}

    public record RoadmapSkillLevelDto(
            String levelId,
            int depth,
            String depthLabel,
            String expectation
    ) {}

    public record RoadmapCaseDto(
            UUID id,
            String title,
            String category,
            CaseDifficulty difficulty,
            AnswerFormat answerFormat,
            String estimatedTimeRange,
            int timeLimitMinutes,
            List<String> matchedSkills
    ) {}

    public record RoadmapSkillDto(
            String id,
            String groupId,
            String name,
            String summary,
            String casesFilterUrl,
            int casesCount,
            List<RoadmapSkillLevelDto> levels,
            List<RoadmapCaseDto> cases
    ) {}
}