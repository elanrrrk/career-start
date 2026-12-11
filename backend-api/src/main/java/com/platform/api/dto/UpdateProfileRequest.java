package com.platform.api.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;

public record UpdateProfileRequest(
        @Email(message = "Некорректный формат email")
        String email,
        @Size(max = 100, message = "Имя не должно превышать 100 символов")
        String firstName,
        @Size(max = 100, message = "Фамилия не должна превышать 100 символов")
        String lastName,
        @Size(max = 200, message = "Специализация не должна превышать 200 символов")
        String headline
) {}