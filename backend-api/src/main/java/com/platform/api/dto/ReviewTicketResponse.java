package com.platform.api.dto;

import com.platform.api.entity.CaseDifficulty;
import com.platform.api.entity.ExpertTicketStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ReviewTicketResponse(
        UUID id,
        UUID attemptId,
        UUID caseId,
        String caseTitle,
        String caseCategory,
        CaseDifficulty caseDifficulty,
        UUID studentId,
        String studentEmail,
        String studentName,
        UUID assignedExpertId,
        ExpertTicketStatus status,
        String expertFeedback,
        String criteriaScoresJson,
        BigDecimal expertEarnings,
        int questionsCount,
        int answersCount,
        List<TicketMessageResponse> messages,
        Instant createdAt,
        Instant updatedAt
) {
    public ReviewTicketResponse(
            UUID id,
            UUID attemptId,
            UUID caseId,
            String caseTitle,
            UUID studentId,
            UUID assignedExpertId,
            ExpertTicketStatus status,
            String expertFeedback,
            int questionsCount,
            int answersCount,
            List<TicketMessageResponse> messages,
            Instant createdAt,
            Instant updatedAt
    ) {
        this(
                id,
                attemptId,
                caseId,
                caseTitle,
                null,
                null,
                studentId,
                null,
                null,
                assignedExpertId,
                status,
                expertFeedback,
                null,
                null,
                questionsCount,
                answersCount,
                messages,
                createdAt,
                updatedAt
        );
    }
}