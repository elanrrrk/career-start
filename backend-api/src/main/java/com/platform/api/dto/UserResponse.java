package com.platform.api.dto;

import com.platform.api.entity.Role;
import com.platform.api.entity.User;
import java.time.Instant;
import java.util.UUID;

public record UserResponse(
    UUID id,
    String email,
    String firstName,
    String lastName,
    String headline,
    Role role,
    boolean isBlocked,
    Instant createdAt
) {
    public UserResponse(UUID id, String email, Role role, boolean isBlocked, Instant createdAt) {
        this(id, email, null, null, null, role, isBlocked, createdAt);
    }

    public static UserResponse from(User user) {
        return new UserResponse(
            user.getId(),
            user.getEmail(),
            user.getFirstName(),
            user.getLastName(),
            user.getHeadline(),
            user.getRole(),
            user.isBlocked(),
            user.getCreatedAt()
        );
    }
}