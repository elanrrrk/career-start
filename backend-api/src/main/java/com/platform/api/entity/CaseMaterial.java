package com.platform.api.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

@Embeddable
public class CaseMaterial {

    @Column(nullable = false, length = 200)
    private String title;

    @Column(nullable = false, length = 30)
    private String type; // DATASET, IMAGE, DOCUMENT, LINK

    @Column(nullable = false, length = 1000)
    private String url;

    @Column(length = 500)
    private String description;

    public CaseMaterial() {}

    public CaseMaterial(String title, String type, String url, String description) {
        this.title = title;
        this.type = type;
        this.url = url;
        this.description = description;
    }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }

    public String getUrl() { return url; }
    public void setUrl(String url) { this.url = url; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
}