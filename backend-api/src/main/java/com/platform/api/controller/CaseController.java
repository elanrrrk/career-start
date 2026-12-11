package com.platform.api.controller;

import com.platform.api.dto.CaseMaterialDto;
import com.platform.api.dto.CaseRequest;
import com.platform.api.dto.CaseResponse;
import com.platform.api.dto.EvaluationCriterionDto;
import com.platform.api.dto.PageResponse;
import com.platform.api.entity.AnswerFormat;
import com.platform.api.entity.Case;
import com.platform.api.entity.CaseDifficulty;
import com.platform.api.entity.CaseMaterial;
import com.platform.api.entity.EvaluationCriterion;
import com.platform.api.entity.User;
import com.platform.api.event.AuditEvent;
import com.platform.api.repository.CaseRepository;
import com.platform.api.repository.UserRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.persistence.criteria.Predicate;
import jakarta.validation.Valid;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Tag(name = "Cases", description = "Управление кейсами и каталог")
@RestController
@RequestMapping("/api/v1/cases")
public class CaseController {

    private static final Set<String> ALLOWED_SORT_FIELDS = Set.of(
        "createdAt", "updatedAt", "title", "category", "timeLimitMinutes", "difficulty"
    );

    private final CaseRepository caseRepository;
    private final UserRepository userRepository;
    private final ApplicationEventPublisher eventPublisher;

    public CaseController(
            CaseRepository caseRepository,
            UserRepository userRepository,
            ApplicationEventPublisher eventPublisher
    ) {
        this.caseRepository = caseRepository;
        this.userRepository = userRepository;
        this.eventPublisher = eventPublisher;
    }

    @Operation(summary = "Получить каталог кейсов с пагинацией, поиском и фильтрацией")
    @GetMapping
    @Transactional(readOnly = true)
    public ResponseEntity<PageResponse<CaseResponse>> getCases(
        @RequestParam(defaultValue = "1") int page,
        @RequestParam(defaultValue = "10") int limit,
        @RequestParam(defaultValue = "createdAt") String sort,
        @RequestParam(required = false) String q,
        @RequestParam(required = false) CaseDifficulty difficulty,
        @RequestParam(required = false) AnswerFormat answerFormat
    ) {
        if (!ALLOWED_SORT_FIELDS.contains(sort)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Недопустимое поле сортировки: " + sort);
        }

        int pageIndex = Math.max(0, page - 1);
        int safeLimit = Math.min(Math.max(1, limit), 100);
        Pageable pageable = PageRequest.of(pageIndex, safeLimit, Sort.by(sort).descending());

        boolean isStaff = isStaffUser();
        boolean hasQuery = (q != null && !q.trim().isBlank());

        Specification<Case> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            if (!isStaff) {
                predicates.add(cb.isTrue(root.get("isPublished")));
            }
            if (hasQuery) {
                String pattern = "%" + q.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                    cb.like(cb.lower(root.get("title")), pattern),
                    cb.like(cb.lower(root.get("category")), pattern)
                ));
            }
            if (difficulty != null) {
                predicates.add(cb.equal(root.get("difficulty"), difficulty));
            }
            if (answerFormat != null) {
                predicates.add(cb.equal(root.get("answerFormat"), answerFormat));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };

        Page<Case> casePage = caseRepository.findAll(spec, pageable);
        var items = casePage.getContent().stream().map(c -> mapToResponse(c, isStaff)).toList();

        return ResponseEntity.ok(new PageResponse<>(
            items,
            casePage.getTotalElements(),
            page,
            safeLimit
        ));
    }

    @Operation(summary = "Получить кейс по ID")
    @GetMapping("/{id}")
    @Transactional(readOnly = true)
    public ResponseEntity<CaseResponse> getCaseById(@PathVariable UUID id) {
        Case c = caseRepository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Кейс не найден"));

        boolean isStaff = isStaffUser();
        if (!c.isPublished() && !isStaff) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Кейс еще не опубликован");
        }

        return ResponseEntity.ok(mapToResponse(c, isStaff));
    }

    @Operation(summary = "Создать новый кейс (только EXPERT или ADMIN)")
    @PostMapping
    @PreAuthorize("hasAnyRole('EXPERT', 'ADMIN')")
    @Transactional
    public ResponseEntity<CaseResponse> createCase(@Valid @RequestBody CaseRequest req, Authentication authentication) {
        UUID authorId = UUID.fromString((String) authentication.getPrincipal());
        User author = userRepository.findById(authorId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Пользователь не найден"));

        Case c = new Case(req.title(), req.description(), req.category(), req.tags(), req.timeLimitMinutes(), author);
        applyExtendedFields(c, req);
        caseRepository.save(c);

        eventPublisher.publishEvent(new AuditEvent(
                authorId,
                "CREATE_CASE",
                "Case",
                c.getId().toString(),
                "Создан кейс: \"" + c.getTitle() + "\", сложность: " + c.getDifficulty()
        ));

        return ResponseEntity.status(HttpStatus.CREATED).body(mapToResponse(c, true));
    }

    @Operation(summary = "Обновить кейс с контролем версии Optimistic Locking (только EXPERT или ADMIN)")
    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('EXPERT', 'ADMIN')")
    @Transactional
    public ResponseEntity<CaseResponse> updateCase(
        @PathVariable UUID id,
        @Valid @RequestBody CaseRequest req,
        @RequestParam Long version,
        Authentication authentication
    ) {
        UUID actorId = UUID.fromString((String) authentication.getPrincipal());
        Case c = caseRepository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Кейс не найден"));

        if (!Objects.equals(c.getVersion(), version)) {
            throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Конфликт версий: запись была изменена другим пользователем. Текущая версия: " + c.getVersion()
            );
        }

        c.setTitle(req.title());
        c.setDescription(req.description());
        c.setCategory(req.category());
        c.setTags(req.tags());
        c.setTimeLimitMinutes(req.timeLimitMinutes());
        applyExtendedFields(c, req);

        caseRepository.save(c);

        eventPublisher.publishEvent(new AuditEvent(
                actorId,
                "UPDATE_CASE",
                "Case",
                c.getId().toString(),
                "Кейс обновлен до версии " + c.getVersion()
        ));

        return ResponseEntity.ok(mapToResponse(c, true));
    }

    @Operation(summary = "Удалить кейс (только EXPERT или ADMIN)")
    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('EXPERT', 'ADMIN')")
    @Transactional
    public ResponseEntity<Void> deleteCase(@PathVariable UUID id, Authentication authentication) {
        UUID actorId = UUID.fromString((String) authentication.getPrincipal());
        Case c = caseRepository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Кейс не найден"));

        caseRepository.deleteById(id);

        eventPublisher.publishEvent(new AuditEvent(
                actorId,
                "DELETE_CASE",
                "Case",
                id.toString(),
                "Удален кейс: " + c.getTitle()
        ));

        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Опубликовать кейс (только EXPERT или ADMIN)")
    @PatchMapping("/{id}/publish")
    @PreAuthorize("hasAnyRole('EXPERT', 'ADMIN')")
    @Transactional
    public ResponseEntity<CaseResponse> publishCase(@PathVariable UUID id, Authentication authentication) {
        UUID actorId = UUID.fromString((String) authentication.getPrincipal());
        Case c = caseRepository.findById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Кейс не найден"));

        c.setPublished(true);
        caseRepository.save(c);

        eventPublisher.publishEvent(new AuditEvent(
                actorId,
                "PUBLISH_CASE",
                "Case",
                c.getId().toString(),
                "Кейс опубликован в общий доступ: " + c.getTitle()
        ));

        return ResponseEntity.ok(mapToResponse(c, true));
    }

    private void applyExtendedFields(Case c, CaseRequest req) {
        CaseDifficulty diff = req.difficulty() != null ? req.difficulty() : CaseDifficulty.MEDIUM;
        c.setDifficulty(diff);

        AnswerFormat fmt = req.answerFormat() != null
                ? req.answerFormat()
                : switch (diff) {
                    case EASY -> AnswerFormat.STRUCTURED;
                    case MEDIUM -> AnswerFormat.SEMI_OPEN;
                    case HARD -> AnswerFormat.OPEN;
                };
        c.setAnswerFormat(fmt);

        if (req.estimatedTimeRange() != null && !req.estimatedTimeRange().isBlank()) {
            c.setEstimatedTimeRange(req.estimatedTimeRange().trim());
        } else {
            c.setEstimatedTimeRange(switch (diff) {
                case EASY -> "до 2 часов";
                case MEDIUM -> "2-6 часов";
                case HARD -> "> 6 часов";
            });
        }

        if (req.requiredSkills() != null) {
            c.setRequiredSkills(req.requiredSkills());
        }
        if (req.materials() != null) {
            c.setMaterials(req.materials().stream()
                    .map(m -> new CaseMaterial(m.title(), m.type(), m.url(), m.description()))
                    .toList());
        }
        if (req.calculationInfo() != null) {
            c.setCalculationInfo(req.calculationInfo());
        }
        if (req.expertCheckTimeMinutes() != null) {
            c.setExpertCheckTimeMinutes(req.expertCheckTimeMinutes());
        }
        if (req.expectedFeedbackFormat() != null) {
            c.setExpectedFeedbackFormat(req.expectedFeedbackFormat());
        }
        if (req.evaluationCriteria() != null) {
            c.setEvaluationCriteria(req.evaluationCriteria().stream()
                    .map(ec -> new EvaluationCriterion(ec.title(), ec.maxPoints(), ec.description()))
                    .toList());
        }
        if (req.recommendedCompetencies() != null) {
            c.setRecommendedCompetencies(req.recommendedCompetencies());
        } else if (req.requiredSkills() != null && (c.getRecommendedCompetencies() == null || c.getRecommendedCompetencies().isEmpty())) {
            c.setRecommendedCompetencies(req.requiredSkills());
        }
    }

    private boolean isStaffUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null && authentication.getAuthorities().stream()
            .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN") || a.getAuthority().equals("ROLE_EXPERT"));
    }

    private CaseResponse mapToResponse(Case c, boolean includeExpertFields) {
        List<String> safeTags = c.getTags() != null ? new ArrayList<>(c.getTags()) : List.of();
        List<String> safeSkills = c.getRequiredSkills() != null ? new ArrayList<>(c.getRequiredSkills()) : List.of();
        List<CaseMaterialDto> safeMaterials = c.getMaterials() != null
                ? c.getMaterials().stream()
                    .map(m -> new CaseMaterialDto(m.getTitle(), m.getType(), m.getUrl(), m.getDescription()))
                    .toList()
                : List.of();

        List<EvaluationCriterionDto> criteria = includeExpertFields && c.getEvaluationCriteria() != null
                ? c.getEvaluationCriteria().stream()
                    .map(ec -> new EvaluationCriterionDto(ec.getTitle(), ec.getMaxPoints(), ec.getDescription()))
                    .toList()
                : List.of();

        List<String> competencies = includeExpertFields && c.getRecommendedCompetencies() != null
                ? new ArrayList<>(c.getRecommendedCompetencies())
                : List.of();

        return new CaseResponse(
            c.getId(),
            c.getTitle(),
            c.getDescription(),
            c.getCategory(),
            c.getDifficulty(),
            c.getAnswerFormat(),
            c.getEstimatedTimeRange(),
            safeTags,
            safeSkills,
            safeMaterials,
            c.isPublished(),
            c.getTimeLimitMinutes(),
            c.getAuthor().getId(),
            c.getVersion(),
            c.getCreatedAt(),
            c.getUpdatedAt(),
            includeExpertFields ? c.getCalculationInfo() : null,
            includeExpertFields ? c.getExpertCheckTimeMinutes() : null,
            includeExpertFields ? c.getExpectedFeedbackFormat() : null,
            criteria,
            competencies
        );
    }
}