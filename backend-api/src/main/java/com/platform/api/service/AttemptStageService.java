package com.platform.api.service;

import com.platform.api.entity.Attempt;
import com.platform.api.entity.AttemptStageHistory;
import com.platform.api.entity.AttemptStatus;
import com.platform.api.repository.AttemptStageHistoryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.UUID;

@Service
public class AttemptStageService {

    private final AttemptStageHistoryRepository stageHistoryRepository;

    public AttemptStageService(AttemptStageHistoryRepository stageHistoryRepository) {
        this.stageHistoryRepository = stageHistoryRepository;
    }

    @Transactional
    public void recordStageTransition(Attempt attempt, AttemptStatus newStage, UUID expertId) {
        Instant now = Instant.now();
        var activeOpt = stageHistoryRepository
                .findFirstByAttemptIdAndValidToDttmIsNullOrderByValidFromDttmDesc(attempt.getId());

        if (activeOpt.isPresent()) {
            AttemptStageHistory active = activeOpt.get();
            if (active.getStage() == newStage && java.util.Objects.equals(active.getExpertId(), expertId)) {
                return;
            }
            active.setValidToDttm(now);
            stageHistoryRepository.save(active);
        }

        AttemptStageHistory next = new AttemptStageHistory(
                attempt.getId(),
                attempt.getTargetCase().getId(),
                attempt.getUser().getId(),
                expertId,
                newStage,
                now
        );
        if (newStage == AttemptStatus.COMPLETED) {
            next.setValidToDttm(now);
        }
        stageHistoryRepository.save(next);
    }
}