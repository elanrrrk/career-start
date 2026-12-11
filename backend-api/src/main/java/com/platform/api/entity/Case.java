package com.platform.api.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "cases")
public class Case {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(nullable = false, length = 100)
    private String category;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20, columnDefinition = "varchar(20) default 'MEDIUM'")
    private CaseDifficulty difficulty = CaseDifficulty.MEDIUM;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30, columnDefinition = "varchar(30) default 'SEMI_OPEN'")
    private AnswerFormat answerFormat = AnswerFormat.SEMI_OPEN;

    @Column(length = 80)
    private String estimatedTimeRange = "2-6 часов";

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "case_tags", joinColumns = @JoinColumn(name = "case_id"))
    @Column(name = "tag")
    private List<String> tags = new ArrayList<>();

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "case_required_skills", joinColumns = @JoinColumn(name = "case_id"))
    @Column(name = "skill", length = 200)
    private List<String> requiredSkills = new ArrayList<>();

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "case_materials", joinColumns = @JoinColumn(name = "case_id"))
    private List<CaseMaterial> materials = new ArrayList<>();

    @Column(columnDefinition = "TEXT")
    private String calculationInfo;

    @Column
    private Integer expertCheckTimeMinutes = 30;

    @Column(columnDefinition = "TEXT")
    private String expectedFeedbackFormat;

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "case_evaluation_criteria", joinColumns = @JoinColumn(name = "case_id"))
    private List<EvaluationCriterion> evaluationCriteria = new ArrayList<>();

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "case_recommended_competencies", joinColumns = @JoinColumn(name = "case_id"))
    @Column(name = "competency", length = 200)
    private List<String> recommendedCompetencies = new ArrayList<>();

    @Column(nullable = false)
    private boolean isPublished = false;

    @Column(nullable = false)
    private int timeLimitMinutes = 60;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "author_id", nullable = false)
    private User author;

    @Version
    @Column(nullable = false)
    private Long version;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @Column(nullable = false)
    private Instant updatedAt = Instant.now();

    public Case() {}

    public Case(String title, String description, String category, List<String> tags, int timeLimitMinutes, User author) {
        this.title = title;
        this.description = description;
        this.category = category;
        this.tags = (tags != null) ? new ArrayList<>(tags) : new ArrayList<>();
        this.timeLimitMinutes = timeLimitMinutes;
        this.author = author;
    }

    @PreUpdate
    public void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public CaseDifficulty getDifficulty() { return difficulty != null ? difficulty : CaseDifficulty.MEDIUM; }
    public void setDifficulty(CaseDifficulty difficulty) { this.difficulty = difficulty; }

    public AnswerFormat getAnswerFormat() { return answerFormat != null ? answerFormat : AnswerFormat.SEMI_OPEN; }
    public void setAnswerFormat(AnswerFormat answerFormat) { this.answerFormat = answerFormat; }

    public String getEstimatedTimeRange() { return estimatedTimeRange; }
    public void setEstimatedTimeRange(String estimatedTimeRange) { this.estimatedTimeRange = estimatedTimeRange; }

    public List<String> getTags() { return tags; }
    public void setTags(List<String> tags) { this.tags = tags != null ? new ArrayList<>(tags) : new ArrayList<>(); }

    public List<String> getRequiredSkills() { return requiredSkills; }
    public void setRequiredSkills(List<String> requiredSkills) {
        this.requiredSkills = requiredSkills != null ? new ArrayList<>(requiredSkills) : new ArrayList<>();
    }

    public List<CaseMaterial> getMaterials() { return materials; }
    public void setMaterials(List<CaseMaterial> materials) {
        this.materials = materials != null ? new ArrayList<>(materials) : new ArrayList<>();
    }

    public String getCalculationInfo() { return calculationInfo; }
    public void setCalculationInfo(String calculationInfo) { this.calculationInfo = calculationInfo; }

    public Integer getExpertCheckTimeMinutes() { return expertCheckTimeMinutes; }
    public void setExpertCheckTimeMinutes(Integer expertCheckTimeMinutes) { this.expertCheckTimeMinutes = expertCheckTimeMinutes; }

    public String getExpectedFeedbackFormat() { return expectedFeedbackFormat; }
    public void setExpectedFeedbackFormat(String expectedFeedbackFormat) { this.expectedFeedbackFormat = expectedFeedbackFormat; }

    public List<EvaluationCriterion> getEvaluationCriteria() { return evaluationCriteria; }
    public void setEvaluationCriteria(List<EvaluationCriterion> evaluationCriteria) {
        this.evaluationCriteria = evaluationCriteria != null ? new ArrayList<>(evaluationCriteria) : new ArrayList<>();
    }

    public List<String> getRecommendedCompetencies() { return recommendedCompetencies; }
    public void setRecommendedCompetencies(List<String> recommendedCompetencies) {
        this.recommendedCompetencies = recommendedCompetencies != null ? new ArrayList<>(recommendedCompetencies) : new ArrayList<>();
    }

    public boolean isPublished() { return isPublished; }
    public void setPublished(boolean published) { isPublished = published; }

    public int getTimeLimitMinutes() { return timeLimitMinutes; }
    public void setTimeLimitMinutes(int timeLimitMinutes) { this.timeLimitMinutes = timeLimitMinutes; }

    public User getAuthor() { return author; }
    public void setAuthor(User author) { this.author = author; }

    public Long getVersion() { return version; }
    public void setVersion(Long version) { this.version = version; }

    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}