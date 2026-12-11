package com.platform.api.repository;

import com.platform.api.entity.UserActivityDay;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserActivityDayRepository extends JpaRepository<UserActivityDay, UUID> {
    Optional<UserActivityDay> findByUserIdAndActivityDate(UUID userId, LocalDate activityDate);
    List<UserActivityDay> findByUserIdOrderByActivityDateDesc(UUID userId);
    List<UserActivityDay> findByUserIdAndActivityDateGreaterThanEqualOrderByActivityDateAsc(UUID userId, LocalDate startDate);
}