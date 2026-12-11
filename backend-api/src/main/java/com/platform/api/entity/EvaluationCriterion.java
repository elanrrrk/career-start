package com.platform.api.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

@Embeddable
public class EvaluationCriterion {

    @Column(nullable = false, length = 200)
    private String title;

    @Column(nullable = false)
    private int maxPoints;

    @Column(length = 500)
    private String description;

    public EvaluationCriterion() {}

    public EvaluationCriterion(String title, int maxPoints, String description) {
        this.title = title;
        this.maxPoints = maxPoints;
        this.description = description;
    }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public int getMaxPoints() { return maxPoints; }
    public void setMaxPoints(int maxPoints) { this.maxPoints = maxPoints; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
}