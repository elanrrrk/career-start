package com.platform.api.dto;

import com.platform.api.entity.AnswerFormat;
import com.platform.api.entity.CaseDifficulty;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record CaseResponse(
    UUID id,
    String title,
    String description,
    String category,
    CaseDifficulty difficulty,
    AnswerFormat answerFormat,
    String estimatedTimeRange,
    List<String> tags,
    List<String> requiredSkills,
    List<CaseMaterialDto> materials,
    boolean isPublished,
    int timeLimitMinutes,
    UUID authorId,
    Long version,
    Instant createdAt,
    Instant updatedAt,
    String calculationInfo,
    Integer expertCheckTimeMinutes,
    String expectedFeedbackFormat,
    List<EvaluationCriterionDto> evaluationCriteria,
    List<String> recommendedCompetencies
) {}