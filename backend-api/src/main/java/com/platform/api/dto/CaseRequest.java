package com.platform.api.dto;

import com.platform.api.entity.AnswerFormat;
import com.platform.api.entity.CaseDifficulty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import java.util.List;

public record CaseRequest(
    @NotBlank String title,
    @NotBlank String description,
    @NotBlank String category,
    List<String> tags,
    @Min(1) int timeLimitMinutes,
    CaseDifficulty difficulty,
    AnswerFormat answerFormat,
    String estimatedTimeRange,
    List<String> requiredSkills,
    @Valid List<CaseMaterialDto> materials,
    String calculationInfo,
    Integer expertCheckTimeMinutes,
    String expectedFeedbackFormat,
    @Valid List<EvaluationCriterionDto> evaluationCriteria,
    List<String> recommendedCompetencies
) {}