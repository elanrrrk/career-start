package com.platform.api.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
    name = "attempt_stage_history",
    indexes = {
        @Index(name = "idx_stage_attempt_valid", columnList = "attempt_id, valid_to_dttm"),
        @Index(name = "idx_stage_user", columnList = "user_id")
    }
)
public class AttemptStageHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "attempt_id", nullable = false)
    private UUID attemptId;

    @Column(name = "case_id", nullable = false)
    private UUID caseId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "expert_id")
    private UUID expertId;

    @Enumerated(EnumType.STRING)
    @Column(name = "stage", nullable = false, length = 50)
    private AttemptStatus stage;

    @Column(name = "valid_from_dttm", nullable = false)
    private Instant validFromDttm;

    @Column(name = "valid_to_dttm")
    private Instant validToDttm;

    public AttemptStageHistory() {}

    public AttemptStageHistory(
            UUID attemptId,
            UUID caseId,
            UUID userId,
            UUID expertId,
            AttemptStatus stage,
            Instant validFromDttm
    ) {
        this.attemptId = attemptId;
        this.caseId = caseId;
        this.userId = userId;
        this.expertId = expertId;
        this.stage = stage;
        this.validFromDttm = validFromDttm;
        this.validToDttm = null;
    }

    public UUID getId() { return id; }
    public UUID getAttemptId() { return attemptId; }
    public UUID getCaseId() { return caseId; }
    public UUID getUserId() { return userId; }
    public UUID getExpertId() { return expertId; }
    public void setExpertId(UUID expertId) { this.expertId = expertId; }
    public AttemptStatus getStage() { return stage; }
    public Instant getValidFromDttm() { return validFromDttm; }
    public Instant getValidToDttm() { return validToDttm; }
    public void setValidToDttm(Instant validToDttm) { this.validToDttm = validToDttm; }
}