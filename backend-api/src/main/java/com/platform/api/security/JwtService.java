package com.platform.api.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

@Service
public class JwtService {

    private static final String CLAIM_TOKEN_TYPE = "tokenType";
    private static final String CLAIM_TOKEN_VERSION = "tv";
    private static final String TYPE_ACCESS = "access";
    private static final String TYPE_REFRESH = "refresh";

    private final SecretKey key;
    private final long accessExpirationMs;
    private final long refreshExpirationMs;

    public JwtService(
        @Value("${app.jwt.secret}") String secret,
        @Value("${app.jwt.access-expiration-ms}") long accessExpirationMs,
        @Value("${app.jwt.refresh-expiration-ms}") long refreshExpirationMs
    ) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.accessExpirationMs = accessExpirationMs;
        this.refreshExpirationMs = refreshExpirationMs;
    }

    public String generateAccessToken(UUID userId, String email, String role) {
        Instant now = Instant.now();
        return Jwts.builder()
            .subject(userId.toString())
            .claim("email", email)
            .claim("role", role)
            .claim(CLAIM_TOKEN_TYPE, TYPE_ACCESS)
            .issuedAt(Date.from(now))
            .expiration(Date.from(now.plusMillis(accessExpirationMs)))
            .signWith(key)
            .compact();
    }

    public String generateRefreshToken(UUID userId, long tokenVersion) {
        Instant now = Instant.now();
        return Jwts.builder()
            .subject(userId.toString())
            .claim(CLAIM_TOKEN_TYPE, TYPE_REFRESH)
            .claim(CLAIM_TOKEN_VERSION, tokenVersion)
            .issuedAt(Date.from(now))
            .expiration(Date.from(now.plusMillis(refreshExpirationMs)))
            .signWith(key)
            .compact();
    }

    public String generateRefreshToken(UUID userId) {
        return generateRefreshToken(userId, 0L);
    }

    public long getRefreshExpirationMs() {
        return refreshExpirationMs;
    }

    public Claims extractClaims(String token) {
        return Jwts.parser()
            .verifyWith(key)
            .build()
            .parseSignedClaims(token)
            .getPayload();
    }

    public boolean isTokenValid(String token) {
        try {
            extractClaims(token);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean isAccessTokenValid(String token) {
        try {
            Claims claims = extractClaims(token);
            String tokenType = claims.get(CLAIM_TOKEN_TYPE, String.class);
            String role = claims.get("role", String.class);
            return TYPE_ACCESS.equals(tokenType) && role != null && !role.isBlank();
        } catch (Exception e) {
            return false;
        }
    }

    public boolean isRefreshTokenValid(String token) {
        try {
            Claims claims = extractClaims(token);
            String tokenType = claims.get(CLAIM_TOKEN_TYPE, String.class);
            return TYPE_REFRESH.equals(tokenType);
        } catch (Exception e) {
            return false;
        }
    }

    public long extractTokenVersion(Claims claims) {
        Number version = claims.get(CLAIM_TOKEN_VERSION, Number.class);
        return version != null ? version.longValue() : 0L;
    }
}