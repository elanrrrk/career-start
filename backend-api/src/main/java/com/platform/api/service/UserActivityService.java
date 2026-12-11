package com.platform.api.service;

import com.platform.api.entity.User;
import com.platform.api.entity.UserActivityDay;
import com.platform.api.repository.UserActivityDayRepository;
import com.platform.api.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

@Service
public class UserActivityService {

    private final UserActivityDayRepository activityDayRepository;
    private final UserRepository userRepository;

    public UserActivityService(
            UserActivityDayRepository activityDayRepository,
            UserRepository userRepository
    ) {
        this.activityDayRepository = activityDayRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public void recordActivity(UUID userId, boolean caseOpened, boolean solutionSubmitted) {
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        UserActivityDay day = activityDayRepository.findByUserIdAndActivityDate(userId, today)
                .orElseGet(() -> {
                    User userRef = userRepository.getReferenceById(userId);
                    return new UserActivityDay(userRef, today);
                });

        day.setActionsCount(day.getActionsCount() + 1);
        if (caseOpened) {
            day.setCasesOpened(day.getCasesOpened() + 1);
        }
        if (solutionSubmitted) {
            day.setSolutionsSubmitted(day.getSolutionsSubmitted() + 1);
        }
        activityDayRepository.save(day);
    }

    @Transactional(readOnly = true)
    public StreakSummary calculateStreaks(UUID userId) {
        List<UserActivityDay> days = activityDayRepository.findByUserIdOrderByActivityDateDesc(userId);
        if (days.isEmpty()) {
            return new StreakSummary(0, 0, 0, null);
        }

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        LocalDate latestDate = days.get(0).getActivityDate();

        int currentStreak = 0;
        if (latestDate.equals(today) || latestDate.equals(today.minusDays(1))) {
            LocalDate expected = latestDate;
            for (UserActivityDay day : days) {
                if (day.getActivityDate().equals(expected)) {
                    currentStreak++;
                    expected = expected.minusDays(1);
                } else if (day.getActivityDate().isBefore(expected)) {
                    break;
                }
            }
        }

        int longestStreak = 1;
        int runningStreak = 1;
        for (int i = 1; i < days.size(); i++) {
            LocalDate prev = days.get(i - 1).getActivityDate();
            LocalDate curr = days.get(i).getActivityDate();
            if (prev.minusDays(1).equals(curr)) {
                runningStreak++;
                if (runningStreak > longestStreak) {
                    longestStreak = runningStreak;
                }
            } else if (!prev.equals(curr)) {
                runningStreak = 1;
            }
        }

        return new StreakSummary(currentStreak, longestStreak, days.size(), latestDate);
    }

    public record StreakSummary(
            int currentStreakDays,
            int longestStreakDays,
            int totalActiveDays,
            LocalDate lastActiveDate
    ) {}
}