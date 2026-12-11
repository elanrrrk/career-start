package com.platform.api.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.platform.api.entity.AttemptStatus;
import com.platform.api.entity.ExpertTicketStatus;
import com.platform.api.entity.ReviewMode;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AttemptResponse(
        UUID id,
        UUID caseId,
        String caseTitle,
        String caseCategory,
        UUID userId,
        AttemptStatus status,
        ReviewMode reviewMode,
        String answers,
        List<String> fileUrls,
        String aiFeedback,
        Instant deadline,
        @JsonProperty("server_time")
        Instant serverTime,
        Instant submittedAt,
        Integer score,
        String feedback,
        UUID ticketId,
        ExpertTicketStatus ticketStatus,
        int questionsCount,
        int answersCount,
        Long version,
        Instant createdAt,
        Instant updatedAt
) {}