package com.platform.api.repository;

import com.platform.api.entity.AttemptStageHistory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AttemptStageHistoryRepository extends JpaRepository<AttemptStageHistory, UUID> {
    Optional<AttemptStageHistory> findFirstByAttemptIdAndValidToDttmIsNullOrderByValidFromDttmDesc(UUID attemptId);
    List<AttemptStageHistory> findByAttemptIdOrderByValidFromDttmAsc(UUID attemptId);
    Page<AttemptStageHistory> findAllByOrderByValidFromDttmDesc(Pageable pageable);
}