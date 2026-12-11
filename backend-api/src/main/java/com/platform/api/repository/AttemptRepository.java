package com.platform.api.repository;

import com.platform.api.entity.Attempt;
import com.platform.api.entity.AttemptStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AttemptRepository extends JpaRepository<Attempt, UUID> {

    @EntityGraph(attributePaths = {"targetCase", "user", "fileUrls"})
    Page<Attempt> findByUserId(UUID userId, Pageable pageable);

    @EntityGraph(attributePaths = {"targetCase", "user", "fileUrls"})
    List<Attempt> findByUserIdOrderByUpdatedAtDesc(UUID userId);

    @EntityGraph(attributePaths = {"targetCase", "user", "fileUrls"})
    Page<Attempt> findByStatus(AttemptStatus status, Pageable pageable);

    @EntityGraph(attributePaths = {"targetCase", "user", "fileUrls"})
    Optional<Attempt> findByIdempotencyKey(String idempotencyKey);

    @EntityGraph(attributePaths = {"targetCase", "user", "fileUrls"})
    Optional<Attempt> findFirstByUserIdAndTargetCaseIdAndStatusInOrderByCreatedAtDesc(
            UUID userId,
            UUID caseId,
            List<AttemptStatus> statuses
    );

    @Override
    @EntityGraph(attributePaths = {"targetCase", "user", "fileUrls"})
    Optional<Attempt> findById(UUID id);
}