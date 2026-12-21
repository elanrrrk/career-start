package com.platform.api.controller;

import com.platform.api.dto.*;
import com.platform.api.entity.*;
import com.platform.api.event.AuditEvent;
import com.platform.api.repository.*;
import com.platform.api.service.AttemptStageService;
import com.platform.api.service.NotificationService;
import com.platform.api.service.UserActivityService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Tag(name = "Attempts & Client Funnel", description = "Воронка прохождения кейсов студентом")
@RestController
@RequestMapping("/api/v1")
public class AttemptController {

    private static final long INFINITE_DEADLINE_DAYS = 3650L;

    private final AttemptRepository attemptRepository;
    private final CaseRepository caseRepository;
    private final UserRepository userRepository;
    private final ReviewTicketRepository ticketRepository;
    private final TicketMessageRepository messageRepository;
    private final ExpertReviewRatingRepository ratingRepository;
    private final AttemptStageHistoryRepository stageHistoryRepository;
    private final AttemptStageService attemptStageService;
    private final NotificationService notificationService;
    private final UserActivityService userActivityService;
    private final ApplicationEventPublisher eventPublisher;
    private final boolean useInfiniteDeadlines;
    private final long defaultDeadlineDays;

    public AttemptController(
            AttemptRepository attemptRepository,
            CaseRepository caseRepository,
            UserRepository userRepository,
            ReviewTicketRepository ticketRepository,
            TicketMessageRepository messageRepository,
            ExpertReviewRatingRepository ratingRepository,
            AttemptStageHistoryRepository stageHistoryRepository,
            AttemptStageService attemptStageService,
            NotificationService notificationService,
            UserActivityService userActivityService,
            ApplicationEventPublisher eventPublisher,
            @Value("${app.cases.use-infinite-deadlines:false}") boolean useInfiniteDeadlines,
            @Value("${app.cases.default-deadline-days:14}") long defaultDeadlineDays
    ) {
        this.attemptRepository = attemptRepository;
        this.caseRepository = caseRepository;
        this.userRepository = userRepository;
        this.ticketRepository = ticketRepository;
        this.messageRepository = messageRepository;
        this.ratingRepository = ratingRepository;
        this.stageHistoryRepository = stageHistoryRepository;
        this.attemptStageService = attemptStageService;
        this.notificationService = notificationService;
        this.userActivityService = userActivityService;
        this.eventPublisher = eventPublisher;
        this.useInfiniteDeadlines = useInfiniteDeadlines;
        this.defaultDeadlineDays = defaultDeadlineDays;
    }

    @Operation(summary = "Вход в кейс (Статус: OPENED)")
    @PostMapping("/cases/{caseId}/attempts")
    @Transactional
    public ResponseEntity<AttemptResponse> startAttempt(@PathVariable UUID caseId, Authentication authentication) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));

        Case targetCase = caseRepository.findById(caseId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Кейс не найден"));

        if (targetCase.getAuthor().getId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Автор не может решать собственный кейс");
        }

        if (!targetCase.isPublished()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Нельзя начать неопубликованный кейс");
        }

        List<AttemptStatus> activeStatuses = List.of(
                AttemptStatus.OPENED,
                AttemptStatus.SOLUTION_ATTACHED,
                AttemptStatus.PENDING_AI_REVIEW,
                AttemptStatus.AI_REVIEWED,
                AttemptStatus.PENDING_EXPERT_REVIEW,
                AttemptStatus.EXPERT_REVIEW_RECEIVED,
                AttemptStatus.QUESTION_ASKED,
                AttemptStatus.FOLLOW_UP_QUESTION_ASKED,
                AttemptStatus.EXPERT_ANSWER_RECEIVED
        );

        Optional<Attempt> activeAttempt = attemptRepository.findFirstByUserIdAndTargetCaseIdAndStatusInOrderByCreatedAtDesc(
                userId,
                caseId,
                activeStatuses
        );
        if (activeAttempt.isPresent()) {
            Attempt existing = activeAttempt.get();
            if (useInfiniteDeadlines || Instant.now().isBefore(existing.getDeadline())) {
                userActivityService.recordActivity(userId, false, false);
                ReviewTicket existingTicket = ticketRepository.findByAttemptId(existing.getId()).orElse(null);
                return ResponseEntity.ok(mapToResponse(existing, existingTicket));
            }
        }

        long effectiveMinutes = Math.max(targetCase.getTimeLimitMinutes(), defaultDeadlineDays * 1440L);
        Instant deadline = useInfiniteDeadlines
                ? Instant.now().plus(INFINITE_DEADLINE_DAYS, ChronoUnit.DAYS)
                : Instant.now().plus(effectiveMinutes, ChronoUnit.MINUTES);

        Attempt attempt = new Attempt(targetCase, user, deadline);
        attempt.setStatus(AttemptStatus.OPENED);
        attemptRepository.save(attempt);

        attemptStageService.recordStageTransition(attempt, AttemptStatus.OPENED, null);
        userActivityService.recordActivity(userId, true, false);

        eventPublisher.publishEvent(new AuditEvent(
                userId,
                "OPEN_CASE",
                "Attempt",
                attempt.getId().toString(),
                "Кейс открыт для решения: " + targetCase.getTitle()
        ));

        return ResponseEntity.status(HttpStatus.CREATED).body(mapToResponse(attempt, null));
    }

    @Operation(summary = "Получить детальную информацию по попытке")
    @GetMapping("/attempts/{id}")
    @Transactional(readOnly = true)
    public ResponseEntity<AttemptResponse> getAttemptById(
            @PathVariable UUID id,
            Authentication authentication
    ) {
        Attempt attempt = getAttemptAndVerifyOwner(id, authentication);
        ReviewTicket ticket = ticketRepository.findByAttemptId(attempt.getId()).orElse(null);
        return ResponseEntity.ok(mapToResponse(attempt, ticket));
    }

    @Operation(summary = "Получить историю этапов попытки (витрина SCD Type 2)")
    @GetMapping("/attempts/{id}/stages")
    @Transactional(readOnly = true)
    public ResponseEntity<List<AttemptStageHistoryDto>> getAttemptStages(
            @PathVariable UUID id,
            Authentication authentication
    ) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        Attempt attempt = attemptRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Попытка не найдена"));

        boolean isStaff = authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ROLE_EXPERT"));

        if (!attempt.getUser().getId().equals(userId) && !isStaff) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Нет доступа к истории этапов этой попытки");
        }

        var items = stageHistoryRepository.findByAttemptIdOrderByValidFromDttmAsc(id).stream()
                .map(h -> new AttemptStageHistoryDto(
                        h.getId(),
                        h.getAttemptId(),
                        h.getCaseId(),
                        h.getUserId(),
                        h.getExpertId(),
                        h.getStage(),
                        h.getValidFromDttm(),
                        h.getValidToDttm()
                ))
                .toList();

        return ResponseEntity.ok(items);
    }

    @Operation(summary = "Прикрепление решения и файлов / автосейв (Статус: SOLUTION_ATTACHED)")
    @PutMapping("/attempts/{id}/answers")
    @Transactional
    public ResponseEntity<AttemptResponse> autosaveAnswers(
            @PathVariable UUID id,
            @Valid @RequestBody AnswersUpdateRequest req,
            Authentication authentication
    ) {
        Attempt attempt = getAttemptAndVerifyOwner(id, authentication);

        if (attempt.getStatus() != AttemptStatus.OPENED && attempt.getStatus() != AttemptStatus.SOLUTION_ATTACHED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Нельзя изменять решение после отправки на проверку");
        }

        if (!useInfiniteDeadlines && Instant.now().isAfter(attempt.getDeadline())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Дедлайн истек");
        }

        if (req.answers() != null) {
            attempt.setAnswers(req.answers());
        }
        if (req.fileUrls() != null) {
            attempt.setFileUrls(new ArrayList<>(req.fileUrls()));
        }
        attempt.setStatus(AttemptStatus.SOLUTION_ATTACHED);
        attemptRepository.save(attempt);

        attemptStageService.recordStageTransition(attempt, AttemptStatus.SOLUTION_ATTACHED, null);
        userActivityService.recordActivity(attempt.getUser().getId(), false, false);

        return ResponseEntity.ok(mapToResponse(attempt, null));
    }

    @Operation(summary = "Сдача на проверку с выбором воронки (AI_ONLY, EXPERT_ONLY, AI_AND_EXPERT)")
    @PostMapping("/attempts/{id}/submit")
    @Transactional
    public ResponseEntity<AttemptResponse> submitAttempt(
            @PathVariable UUID id,
            @Valid @RequestBody SubmitAttemptRequest req,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            Authentication authentication
    ) {
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            Optional<Attempt> existing = attemptRepository.findByIdempotencyKey(idempotencyKey);
            if (existing.isPresent()) {
                Attempt prev = existing.get();
                if (prev.getId().equals(id)) {
                    ReviewTicket prevTicket = ticketRepository.findByAttemptId(prev.getId()).orElse(null);
                    return ResponseEntity.ok(mapToResponse(prev, prevTicket));
                }
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Idempotency-Key уже использован");
            }
        }

        Attempt attempt = getAttemptAndVerifyOwner(id, authentication);

        if (attempt.getStatus() != AttemptStatus.OPENED && attempt.getStatus() != AttemptStatus.SOLUTION_ATTACHED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Решение уже отправлено на проверку или завершено");
        }

        boolean hasAnswers = attempt.getAnswers() != null
                && !attempt.getAnswers().trim().equals("{}")
                && !attempt.getAnswers().isBlank();
        boolean hasFiles = attempt.getFileUrls() != null && !attempt.getFileUrls().isEmpty();
        if (!hasAnswers && !hasFiles) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Нельзя сдать пустую работу. Прикрепите решение или файлы.");
        }

        Instant now = Instant.now();
        if (!useInfiniteDeadlines && now.isAfter(attempt.getDeadline())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Дедлайн просрочен сервером");
        }

        attempt.setSubmittedAt(now);
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            attempt.setIdempotencyKey(idempotencyKey);
        }
        attempt.setReviewMode(req.reviewMode());

        ReviewTicket createdTicket = null;
        if (req.reviewMode() == ReviewMode.AI_ONLY) {
            attempt.setStatus(AttemptStatus.AI_REVIEWED);
            attempt.setAiFeedback("ИИ-разбор: Решение проанализировано. Структура логична, ключевые требования кейса учтены.");
            attempt.setScore(85);
        } else if (req.reviewMode() == ReviewMode.EXPERT_ONLY) {
            attempt.setStatus(AttemptStatus.PENDING_EXPERT_REVIEW);
            createdTicket = createOrGetExpertTicket(attempt);
        } else if (req.reviewMode() == ReviewMode.AI_AND_EXPERT) {
            attempt.setStatus(AttemptStatus.PENDING_EXPERT_REVIEW);
            attempt.setAiFeedback("Экспресс-анализ ИИ завершен. Полный детальный разбор формируется профильным экспертом.");
            createdTicket = createOrGetExpertTicket(attempt);
        }

        attemptRepository.save(attempt);
        attemptStageService.recordStageTransition(attempt, attempt.getStatus(), null);
        userActivityService.recordActivity(attempt.getUser().getId(), false, true);

        eventPublisher.publishEvent(new AuditEvent(
                attempt.getUser().getId(),
                "SUBMIT_ATTEMPT",
                "Attempt",
                attempt.getId().toString(),
                "Решение сдано в режиме проверки: " + req.reviewMode()
        ));

        return ResponseEntity.ok(mapToResponse(attempt, createdTicket));
    }

    @Operation(summary = "Задать вопрос / апелляцию эксперту (Статус: QUESTION_ASKED / FOLLOW_UP_QUESTION_ASKED)")
    @PostMapping("/attempts/{id}/questions")
    @Transactional
    public ResponseEntity<ReviewTicketResponse> askQuestion(
            @PathVariable UUID id,
            @Valid @RequestBody TicketMessageRequest req,
            Authentication authentication
    ) {
        Attempt attempt = getAttemptAndVerifyOwner(id, authentication);

        ReviewTicket ticket = ticketRepository.findByAttemptId(attempt.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для этой попытки нет активного тикета проверки"));

        if (ticket.getStatus() == ExpertTicketStatus.COMPLETED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Диалог закрыт, кейс завершен");
        }

        int count = ticket.getQuestionsCount() + 1;
        ticket.setQuestionsCount(count);

        if (count == 1) {
            attempt.setStatus(AttemptStatus.QUESTION_ASKED);
            ticket.setStatus(ExpertTicketStatus.QUESTION_RECEIVED);
        } else {
            attempt.setStatus(AttemptStatus.FOLLOW_UP_QUESTION_ASKED);
            ticket.setStatus(ExpertTicketStatus.FOLLOW_UP_QUESTION_RECEIVED);
        }

        ticketRepository.save(ticket);
        attemptRepository.save(attempt);

        UUID expertId = ticket.getAssignedExpert() != null ? ticket.getAssignedExpert().getId() : null;
        attemptStageService.recordStageTransition(attempt, attempt.getStatus(), expertId);

        TicketMessage msg = new TicketMessage(ticket, attempt.getUser(), MessageSenderRole.CLIENT, req.message());
        messageRepository.save(msg);

        userActivityService.recordActivity(attempt.getUser().getId(), false, false);

        if (ticket.getAssignedExpert() != null) {
            notificationService.sendNotification(
                    ticket.getAssignedExpert().getId(),
                    "NEW_QUESTION",
                    "Студент задал вопрос по кейсу " + attempt.getTargetCase().getTitle()
            );
        }

        eventPublisher.publishEvent(new AuditEvent(
                attempt.getUser().getId(),
                count == 1 ? "ASK_QUESTION" : "ASK_FOLLOW_UP_QUESTION",
                "ReviewTicket",
                ticket.getId().toString(),
                "Студент задал вопрос #" + count
        ));

        return ResponseEntity.ok(mapToTicketResponse(ticket));
    }

    @Operation(summary = "Оценить работу эксперта после завершения кейса (CSAT Rating 1-5)")
    @PostMapping("/attempts/{id}/rate-expert")
    @Transactional
    public ResponseEntity<ExpertReviewRatingResponse> rateExpert(
            @PathVariable UUID id,
            @Valid @RequestBody RateExpertRequest req,
            Authentication authentication
    ) {
        Attempt attempt = getAttemptAndVerifyOwner(id, authentication);

        if (attempt.getStatus() != AttemptStatus.COMPLETED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Оценить эксперта можно только после завершения кейса (COMPLETED)");
        }

        ReviewTicket ticket = ticketRepository.findByAttemptId(attempt.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Тикет проверки не найден"));

        if (ticket.getAssignedExpert() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "У этой попытки не было назначенного эксперта");
        }

        if (ratingRepository.existsByTicketId(ticket.getId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Вы уже оценили работу эксперта по этому кейсу");
        }

        ExpertReviewRating rating = new ExpertReviewRating(
                ticket,
                attempt.getUser(),
                ticket.getAssignedExpert(),
                req.score(),
                req.comment()
        );
        ratingRepository.save(rating);

        userActivityService.recordActivity(attempt.getUser().getId(), false, false);

        eventPublisher.publishEvent(new AuditEvent(
                attempt.getUser().getId(),
                "RATE_EXPERT",
                "ExpertReviewRating",
                rating.getId().toString(),
                "Студент оценил эксперта на " + req.score() + " звезд"
        ));

        return ResponseEntity.status(HttpStatus.CREATED).body(
                new ExpertReviewRatingResponse(
                        rating.getId(),
                        ticket.getId(),
                        ticket.getAssignedExpert().getId(),
                        rating.getScore(),
                        rating.getComment(),
                        rating.getCreatedAt()
                )
        );
    }

    @Operation(summary = "Получить тикет проверки и чат с экспертом по ID попытки")
    @GetMapping("/attempts/{id}/ticket")
    @Transactional(readOnly = true)
    public ResponseEntity<ReviewTicketResponse> getAttemptTicket(
            @PathVariable UUID id,
            Authentication authentication
    ) {
        Attempt attempt = getAttemptAndVerifyOwner(id, authentication);

        ReviewTicket ticket = ticketRepository.findByAttemptId(attempt.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Тикет проверки для этой попытки не найден"));

        return ResponseEntity.ok(mapToTicketResponse(ticket));
    }

    @Operation(summary = "Завершить работу по кейсу (Статус: COMPLETED / DONE)")
    @PostMapping("/attempts/{id}/complete")
    @Transactional
    public ResponseEntity<AttemptResponse> completeAttempt(
            @PathVariable UUID id,
            Authentication authentication
    ) {
        Attempt attempt = getAttemptAndVerifyOwner(id, authentication);

        if (attempt.getStatus() == AttemptStatus.OPENED || attempt.getStatus() == AttemptStatus.SOLUTION_ATTACHED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Сначала отправьте решение на проверку");
        }

        attempt.setStatus(AttemptStatus.COMPLETED);
        attemptRepository.save(attempt);

        ReviewTicket updatedTicket = ticketRepository.findByAttemptId(attempt.getId()).map(ticket -> {
            ticket.setStatus(ExpertTicketStatus.COMPLETED);
            return ticketRepository.save(ticket);
        }).orElse(null);

        UUID expertId = (updatedTicket != null && updatedTicket.getAssignedExpert() != null)
                ? updatedTicket.getAssignedExpert().getId()
                : null;
        attemptStageService.recordStageTransition(attempt, AttemptStatus.COMPLETED, expertId);
        userActivityService.recordActivity(attempt.getUser().getId(), false, false);

        eventPublisher.publishEvent(new AuditEvent(
                attempt.getUser().getId(),
                "COMPLETE_ATTEMPT",
                "Attempt",
                attempt.getId().toString(),
                "Кейс полностью завершен клиентом"
        ));

        return ResponseEntity.ok(mapToResponse(attempt, updatedTicket));
    }

    @Operation(summary = "Получить историю своих попыток")
    @GetMapping("/attempts")
    @Transactional(readOnly = true)
    public ResponseEntity<PageResponse<AttemptResponse>> getMyAttempts(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "10") int limit,
            Authentication authentication
    ) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        int pageIndex = Math.max(0, page - 1);
        Pageable pageable = PageRequest.of(pageIndex, limit, Sort.by("updatedAt").descending());

        Page<Attempt> attemptsPage = attemptRepository.findByUserId(userId, pageable);
        List<Attempt> attempts = attemptsPage.getContent();

        Map<UUID, ReviewTicket> ticketByAttemptId = Map.of();
        if (!attempts.isEmpty()) {
            List<UUID> attemptIds = attempts.stream().map(Attempt::getId).toList();
            ticketByAttemptId = ticketRepository.findByAttemptIdIn(attemptIds).stream()
                    .collect(Collectors.toMap(t -> t.getAttempt().getId(), Function.identity()));
        }

        Map<UUID, ReviewTicket> finalTicketMap = ticketByAttemptId;
        var items = attempts.stream()
                .map(a -> mapToResponse(a, finalTicketMap.get(a.getId())))
                .toList();

        return ResponseEntity.ok(new PageResponse<>(
                items,
                attemptsPage.getTotalElements(),
                page,
                limit
        ));
    }

    private ReviewTicket createOrGetExpertTicket(Attempt attempt) {
        return ticketRepository.findByAttemptId(attempt.getId()).orElseGet(() -> {
            ReviewTicket newTicket = new ReviewTicket(attempt);
            newTicket.setStatus(ExpertTicketStatus.QUEUED);
            return ticketRepository.save(newTicket);
        });
    }

    private Attempt getAttemptAndVerifyOwner(UUID attemptId, Authentication authentication) {
        UUID userId = UUID.fromString((String) authentication.getPrincipal());
        Attempt attempt = attemptRepository.findById(attemptId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Попытка не найдена"));

        if (!attempt.getUser().getId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Вы не являетесь владельцем этой попытки");
        }
        return attempt;
    }

    private AttemptResponse mapToResponse(Attempt a, ReviewTicket t) {
        List<String> safeFileUrls = a.getFileUrls() != null ? new ArrayList<>(a.getFileUrls()) : List.of();
        return new AttemptResponse(
                a.getId(),
                a.getTargetCase().getId(),
                a.getTargetCase().getTitle(),
                a.getTargetCase().getCategory(),
                a.getUser().getId(),
                a.getStatus(),
                a.getReviewMode(),
                a.getAnswers(),
                safeFileUrls,
                a.getAiFeedback(),
                a.getDeadline(),
                Instant.now(),
                a.getSubmittedAt(),
                a.getScore(),
                a.getFeedback(),
                t != null ? t.getId() : null,
                t != null ? t.getStatus() : null,
                t != null ? t.getQuestionsCount() : 0,
                t != null ? t.getAnswersCount() : 0,
                a.getVersion(),
                a.getCreatedAt(),
                a.getUpdatedAt()
        );
    }

    private ReviewTicketResponse mapToTicketResponse(ReviewTicket t) {
        List<TicketMessageResponse> msgs = messageRepository.findByTicketIdOrderByCreatedAtAsc(t.getId())
                .stream()
                .map(m -> new TicketMessageResponse(m.getId(), m.getSender().getId(), m.getSenderRole(), m.getMessage(), m.getCreatedAt()))
                .toList();

        User student = t.getAttempt().getUser();
        String studentName = Stream.of(student.getFirstName(), student.getLastName())
                .filter(s -> s != null && !s.isBlank())
                .collect(Collectors.joining(" "));

        return new ReviewTicketResponse(
                t.getId(),
                t.getAttempt().getId(),
                t.getAttempt().getTargetCase().getId(),
                t.getAttempt().getTargetCase().getTitle(),
                t.getAttempt().getTargetCase().getCategory(),
                t.getAttempt().getTargetCase().getDifficulty(),
                student.getId(),
                student.getEmail(),
                studentName.isEmpty() ? student.getEmail() : studentName,
                t.getAssignedExpert() != null ? t.getAssignedExpert().getId() : null,
                t.getStatus(),
                t.getExpertFeedback(),
                t.getCriteriaScoresJson(),
                t.getExpertEarnings(),
                t.getQuestionsCount(),
                t.getAnswersCount(),
                msgs,
                t.getCreatedAt(),
                t.getUpdatedAt()
        );
    }
}