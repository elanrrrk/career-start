package com.platform.api.dto;

import com.platform.api.entity.User;
import java.util.UUID;

public record AuthResponse(
        UserDto user,
        String accessToken,
        String refreshToken,
        String tokenType
) {
    public record UserDto(
            UUID id,
            String email,
            String firstName,
            String lastName,
            String headline,
            String role
    ) {}

    public AuthResponse(String accessToken, String refreshToken) {
        this(null, accessToken, refreshToken, "Bearer");
    }

    public static AuthResponse of(UUID id, String email, String role, String accessToken, String refreshToken) {
        return new AuthResponse(
                new UserDto(id, email, null, null, null, role),
                accessToken,
                refreshToken,
                "Bearer"
        );
    }

    public static AuthResponse of(User user, String accessToken, String refreshToken) {
        return new AuthResponse(
                new UserDto(
                        user.getId(),
                        user.getEmail(),
                        user.getFirstName(),
                        user.getLastName(),
                        user.getHeadline(),
                        user.getRole().name()
                ),
                accessToken,
                refreshToken,
                "Bearer"
        );
    }
}