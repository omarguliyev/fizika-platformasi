"use client";

import { useState, useEffect, useCallback, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, Label, Input } from "@/components/ui/input";
import { Loading, EmptyState } from "@/components/ui/loading";

type Resource = {
  id: string;
  title: string;
  description?: string | null;
  category?: string | null;
  categories?: string[];
  topic?: string | null;
  level?: string | null;
  resourceType?: string | null;
  year?: number | null;
  stage?: string | null;
  tags?: string[];
  fileSize?: number | null;
  originalFilename?: string | null;
  fileUrl?: string | null;
};

type Category = { id: string; name: string };
type ResourceFilters = {
  category: string;
  level: string;
  resourceType: string;
  search: string;
};

interface ResourceBrowserProps {
  level?: "JUNIOR" | "SENIOR" | null;
  title: string;
  subtitle?: string;
  showSearch?: boolean;
  showResourceType?: boolean;
}

const LEVEL_BADGE: Record<string, string> = {
  JUNIOR: "bg-surface-success border-success/20 text-success",
  SENIOR: "bg-surface-info border-info/20 text-info",
  BOTH: "bg-surface-warning border-warning/20 text-warning",
};

const TYPE_LABEL: Record<string, string> = {
  BOOK: "Kitab",
  PDF: "PDF",
  VIDEO: "Video dərs",
  TEST: "Test",
  ARTICLE: "Məqalə",
  PAST_PAPER: "Keçmiş Məsələ",
};

export function ResourceBrowser({
  level: levelProp,
  title,
  subtitle,
  showSearch = false,
  showResourceType = false,
}: ResourceBrowserProps) {
  const [resources, setResources] = useState<Resource[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const initialFilters: ResourceFilters = {
    category: "",
    level: levelProp ?? "",
    resourceType: "",
    search: "",
  };
  const [draftFilters, setDraftFilters] = useState(initialFilters);
  const [appliedFilters, setAppliedFilters] = useState(initialFilters);
  const [hasMore, setHasMore] = useState(true);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch("/api/categories?type=TOPIC");
      if (!res.ok) return;
      setCategories(await res.json());
    } catch {
      // continue without categories
    }
  }, []);

  const fetchResources = useCallback(async (append = false, offset = 0) => {
    if (!append) setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (appliedFilters.level) params.append("level", appliedFilters.level);
      if (appliedFilters.category) params.append("category", appliedFilters.category);
      if (appliedFilters.resourceType) params.append("resourceType", appliedFilters.resourceType);
      if (appliedFilters.search) params.append("search", appliedFilters.search);
      params.append("limit", "50");
      params.append("offset", String(append ? offset : 0));
      const res = await fetch(`/api/resources?${params.toString()}`);
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "Resurslar yüklənərkən xəta baş verdi.",
        );
      }
      if (append) {
        setResources((prev) => [...prev, ...payload.data]);
      } else {
        setResources(payload.data);
      }
      setHasMore(payload.hasMore ?? false);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Resurslar yüklənərkən xəta baş verdi.",
      );
    } finally {
      setLoading(false);
    }
  }, [appliedFilters]);

  useEffect(() => {
    void Promise.resolve().then(fetchCategories);
  }, [fetchCategories]);

  useEffect(() => {
    void Promise.resolve().then(() => fetchResources(false));
  }, [fetchResources]);

  const updateFilter = (key: keyof ResourceFilters, value: string) => {
    const update = (current: ResourceFilters) => ({ ...current, [key]: value });
    setDraftFilters(update);
    if (!showSearch) setAppliedFilters(update);
  };

  const handleFilterSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAppliedFilters(draftFilters);
  };

  const resetFilters = () => {
    const defaults: ResourceFilters = {
      category: "",
      level: levelProp ?? "",
      resourceType: "",
      search: "",
    };
    setDraftFilters(defaults);
    setAppliedFilters(defaults);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center py-24">
        <Loading label="Yüklənir" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center py-24">
        <EmptyState
          title="Xəta"
          description={error}
          action={
            <Button variant="default" onClick={() => fetchResources(false)}>
              Yenidən cəhd et
            </Button>
          }
        />
      </div>
    );
  }

  const typeLabel = (t?: string | null) => {
    return TYPE_LABEL[t ?? ""] || t || "-";
  };

  const categoryLabel = (c?: string | null) => {
    switch (c) {
      case "mexanika": return "Mexanika";
      case "elektrik": return "Elektrik";
      case "termodinamika": return "Termodinamika";
      case "optika": return "Optika";
      case "maqnetizm": return "Maqnetizm";
      default: return c || "-";
    }
  };

  const levelLabel = (l?: string | null) => {
    if (l === "JUNIOR") return "Junior";
    if (l === "SENIOR") return "Senior";
    if (l === "BOTH") return "Hər iki səviyyə";
    return l || "-";
  };

  const hasAnyFilter =
    appliedFilters.category ||
    appliedFilters.level ||
    appliedFilters.resourceType ||
    appliedFilters.search;

  const loadMoreButton = hasMore ? (
    <div className="flex justify-center mt-4">
      <button
        type="button"
        onClick={() => fetchResources(true, resources.length)}
        disabled={loading}
        className="px-6 py-2 rounded-md border border-input text-sm font-medium hover:bg-accent hover:text-accent-foreground transition-colors disabled:opacity-50"
      >
        {loading ? "Yüklənir..." : "Daha çox yüklə"}
      </button>
    </div>
  ) : null;

  const filterControls = (
    <div className="grid md:grid-cols-12 gap-4 items-start">
      {showSearch && (
        <div className="md:col-span-4 relative">
          <Label htmlFor="resource-search">Axtarış</Label>
          <Input
            id="resource-search"
            placeholder="Kitab adı, mövzu..."
            value={draftFilters.search}
            onChange={(e) => updateFilter("search", e.target.value)}
            className="pl-9"
          />
          <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M10.5 10.5a6 6 0 100-12 6 6 0 000 12z" />
            </svg>
          </div>
        </div>
      )}
      <div className="md:col-span-3">
        <Label htmlFor="category-select">Kateqorija</Label>
        <Select
          id="category-select"
          value={draftFilters.category}
          onChange={(e) => updateFilter("category", e.target.value)}
        >
          <option value="">Bütün kateqoriyalar</option>
          {categories.map((category) => (
            <option key={category.id} value={category.name}>
              {category.name}
            </option>
          ))}
        </Select>
      </div>
      {!levelProp && (
        <div className="md:col-span-3">
          <Label htmlFor="level-select">Səviyyə</Label>
          <Select
            id="level-select"
            value={draftFilters.level}
            onChange={(e) => updateFilter("level", e.target.value)}
          >
            <option value="">Bütün səviyyələr</option>
            <option value="JUNIOR">Junior</option>
            <option value="SENIOR">Senior</option>
            <option value="BOTH">Hər iki</option>
          </Select>
        </div>
      )}
      {showResourceType && (
        <div className="md:col-span-2">
          <Label htmlFor="type-select">Növ</Label>
          <Select
            id="type-select"
            value={draftFilters.resourceType}
            onChange={(e) => updateFilter("resourceType", e.target.value)}
          >
            <option value="">Bütün növlər</option>
            <option value="BOOK">Kitab</option>
            <option value="PDF">PDF</option>
            <option value="VIDEO">Video</option>
            <option value="TEST">Test</option>
            <option value="ARTICLE">Məqalə</option>
          </Select>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-8">
      {subtitle && (
        <div className="text-center">
          <h2 className="text-xl font-semibold text-foreground mb-2 tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
      )}

      {showSearch ? (
        <form onSubmit={handleFilterSubmit} className="space-y-4">
          {filterControls}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-md border border-input px-3 py-2 text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              Sıfırla
            </button>
            <button
              type="submit"
              className="rounded-md border border-input px-3 py-2 text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              Göstər
            </button>
          </div>
        </form>
      ) : (
        filterControls
      )}

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {resources.length} resurs
        {hasAnyFilter && <span>· filtrləndi</span>}
      </div>

      {resources.length === 0 ? (
        <EmptyState
          title="Heç bir resurs tapılmadı"
          description="Seçilmiş kriterlərə uyğun resurs yoxdur."
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {resources.map((resource) => (
            <Card key={resource.id} className="p-5 flex flex-col h-full">
              <CardHeader className="pb-3">
                <Badge variant="outline" className="mb-2">
                  {typeLabel(resource.resourceType)}
                </Badge>
                <CardTitle className="text-base">{resource.title}</CardTitle>
                {resource.description && (
                  <CardDescription className="text-xs line-clamp-2 mb-3">
                    {resource.description}
                  </CardDescription>
                )}
                <div className="flex flex-wrap gap-2 text-xs mb-3">
                  {(resource.categories?.length
                    ? resource.categories
                    : resource.category
                      ? [resource.category]
                      : []
                  ).map((category) => (
                    <Badge key={category} variant="outline">
                      {categoryLabel(category)}
                    </Badge>
                  ))}
                  {resource.level && (
                    <span
                      className={`rounded-full border px-2 py-0.5 font-semibold ${LEVEL_BADGE[resource.level] || "border-input text-muted-foreground"}`}
                    >
                      {levelLabel(resource.level)}
                    </span>
                  )}
                  {resource.year && <span>{resource.year}</span>}
                  {resource.stage && <span>{resource.stage}</span>}
                  {resource.fileSize && (
                    <span>
                      {(resource.fileSize / 1024 / 1024).toFixed(2)} MB
                    </span>
                  )}
                </div>
                {resource.originalFilename && (
                  <p className="text-xs text-muted-foreground mt-1 truncate max-w-full">
                    {resource.originalFilename}
                  </p>
                )}
              </CardHeader>
              <CardContent className="flex-1">
                <div className="mt-auto">
                  <div className="grid grid-cols-2 gap-2">
                    {resource.resourceType === "TEST" ? (
                      <Link
                        href={`/tests/${resource.id}`}
                        className="Button w-full"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Button variant="default" size="sm" className="w-full">
                          Testə başla
                        </Button>
                      </Link>
                    ) : (
                      <>
                        <Link
                          href={`/api/resources/${resource.id}/download`}
                          className="Button w-full"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button variant="outline" size="sm" className="w-full">
                            Görüntülə
                          </Button>
                        </Link>
                        <Link
                          href={`/api/resources/${resource.id}/download?download=1`}
                          className="Button w-full"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button variant="secondary" size="sm" className="w-full">
                            Yüklə
                          </Button>
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {loadMoreButton}
        </div>
      )}
    </div>
  );
}
