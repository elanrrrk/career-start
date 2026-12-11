package com.platform.api.controller;

import com.platform.api.dto.ExpertStatsResponse;
import com.platform.api.entity.ExpertReviewRating;
import com.platform.api.entity.ExpertTicketStatus;
import com.platform.api.entity.ReviewTicket;
import com.platform.api.repository.ExpertReviewRatingRepository;
import com.platform.api.repository.ReviewTicketRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

@Tag(name = "Expert Showcase", description = "Витрина и статистика личного кабинета эксперта")
@RestController
@RequestMapping("/api/v1/expert")
@PreAuthorize("hasAnyRole('EXPERT', 'ADMIN')")
public class ExpertController {

    private final ReviewTicketRepository ticketRepository;
    private final ExpertReviewRatingRepository ratingRepository;

    public ExpertController(
            ReviewTicketRepository ticketRepository,
            ExpertReviewRatingRepository ratingRepository
    ) {
        this.ticketRepository = ticketRepository;
        this.ratingRepository = ratingRepository;
    }

    @Operation(summary = "Получить витрину эксперта (отработано / заработано / рейтинг / чаты)")
    @GetMapping("/stats")
    @Transactional(readOnly = true)
    public ResponseEntity<ExpertStatsResponse> getMyExpertStats(Authentication authentication) {
        UUID expertId = UUID.fromString((String) authentication.getPrincipal());

        List<ReviewTicket> myTickets = ticketRepository.findAllByAssignedExpertId(expertId);
        int completedReviewsCount = (int) myTickets.stream()
                .filter(t -> t.getExpertFeedback() != null && !t.getExpertFeedback().isBlank())
                .count();
        int closedChatsCount = (int) myTickets.stream()
                .filter(t -> t.getStatus() == ExpertTicketStatus.COMPLETED)
                .count();
        int activeChatsCount = myTickets.size() - closedChatsCount;
        int queuedTicketsCount = (int) ticketRepository.countByStatus(ExpertTicketStatus.QUEUED);

        BigDecimal totalEarnings = myTickets.stream()
                .map(ReviewTicket::getExpertEarnings)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<ExpertReviewRating> ratings = ratingRepository.findByExpertIdOrderByCreatedAtDesc(expertId);
        Double averageRating = ratings.isEmpty()
                ? null
                : Math.round(ratings.stream().mapToInt(ExpertReviewRating::getScore).average().orElse(0.0) * 10.0) / 10.0;

        List<ExpertStatsResponse.RatingItemDto> recentRatings = ratings.stream()
                .limit(10)
                .map(r -> new ExpertStatsResponse.RatingItemDto(
                        r.getId(),
                        r.getTicket().getAttempt().getTargetCase().getTitle(),
                        r.getScore(),
                        r.getComment(),
                        r.getCreatedAt()
                ))
                .toList();

        return ResponseEntity.ok(new ExpertStatsResponse(
                completedReviewsCount,
                activeChatsCount,
                closedChatsCount,
                queuedTicketsCount,
                totalEarnings,
                averageRating,
                ratings.size(),
                recentRatings
        ));
    }
}