package com.platform.api.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
    @NotBlank @Email String email,
    @NotBlank @Size(min = 6, message = "Пароль должен содержать минимум 6 символов") String password,
    @Size(max = 100, message = "Имя не должно превышать 100 символов") String firstName,
    @Size(max = 100, message = "Фамилия не должна превышать 100 символов") String lastName
) {}