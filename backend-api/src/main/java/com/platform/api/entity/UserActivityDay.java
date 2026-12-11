package com.platform.api.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(
    name = "user_activity_days",
    uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "activity_date"})
)
public class UserActivityDay {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "activity_date", nullable = false)
    private LocalDate activityDate;

    @Column(nullable = false)
    private int actionsCount = 0;

    @Column(nullable = false)
    private int casesOpened = 0;

    @Column(nullable = false)
    private int solutionsSubmitted = 0;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    public UserActivityDay() {}

    public UserActivityDay(User user, LocalDate activityDate) {
        this.user = user;
        this.activityDate = activityDate;
    }

    public UUID getId() { return id; }
    public User getUser() { return user; }
    public LocalDate getActivityDate() { return activityDate; }
    public int getActionsCount() { return actionsCount; }
    public void setActionsCount(int actionsCount) { this.actionsCount = actionsCount; }
    public int getCasesOpened() { return casesOpened; }
    public void setCasesOpened(int casesOpened) { this.casesOpened = casesOpened; }
    public int getSolutionsSubmitted() { return solutionsSubmitted; }
    public void setSolutionsSubmitted(int solutionsSubmitted) { this.solutionsSubmitted = solutionsSubmitted; }
    public Instant getCreatedAt() { return createdAt; }
}