/** @jsxImportSource @openrin/jsx */
import type { SsrNode } from "@openrin/jsx";
import { Column, Container, Icon, Row, Surface, Text } from "@openrin/ui/ssr";
import { ArrowRight, ExternalLink } from "lucide";
import { getUsesCategoryLabel, getUsesPublicCopy } from "../i18n/public.ts";
import { localizeNowPath } from "../lib/paths.ts";
import { USES_CATEGORIES, type UsesCategory, type UsesItemDTO } from "../lib/types.ts";
import { sanitizeHttpUrl, sanitizeImageUrl } from "../lib/url-guard.ts";

export interface UsesPageData {
  items: UsesItemDTO[];
}

interface GroupedCategory {
  category: UsesCategory;
  label: string;
  items: UsesItemDTO[];
}

function groupByCategory(items: UsesItemDTO[], locale: string): GroupedCategory[] {
  const buckets = new Map<UsesCategory, UsesItemDTO[]>();
  for (const cat of USES_CATEGORIES) {
    buckets.set(cat, []);
  }
  for (const item of items) {
    buckets.get(item.category)?.push(item);
  }
  const groups: GroupedCategory[] = [];
  for (const cat of USES_CATEGORIES) {
    const list = buckets.get(cat) ?? [];
    if (list.length > 0) {
      groups.push({
        category: cat,
        label: getUsesCategoryLabel(locale, cat),
        items: list,
      });
    }
  }
  return groups;
}

export function renderUsesContent(
  data: UsesPageData,
  locale: string,
  defaultLocale?: string,
): SsrNode {
  const copy = getUsesPublicCopy(locale);
  const nowHref = localizeNowPath("/now", locale, defaultLocale);
  const groups = groupByCategory(data.items, locale);

  return (
    <Container size="md">
      <Column gap={5} class="rin-now-page">
        <Row align="start" justify="between" gap={4} wrap class="rin-now-header">
          <Column gap={1} class="rin-now-heading">
            <Text as="h1" size="xl" weight="bold">
              {copy.title}
            </Text>
          </Column>
          <a href={nowHref} class="rin-now-nav-pill">
            <span>{copy.nowLink}</span>
            <Icon icon={ArrowRight} size={14} />
          </a>
        </Row>

        {groups.length > 1 ? (
          <nav aria-label={copy.title} class="rin-uses-anchors">
            <Row gap={2} wrap align="center">
              {groups.map((group) => (
                <a
                  key={group.category}
                  href={`#uses-${group.category}`}
                  class="rin-uses-anchor-pill"
                >
                  {group.label}
                </a>
              ))}
            </Row>
          </nav>
        ) : null}

        {groups.length === 0 ? (
          <Surface variant="bordered" padding="lg" class="rin-now-empty">
            <Column gap={2} align="center">
              <Text size="md" weight="medium">
                {copy.emptyTitle}
              </Text>
              <Text size="sm" tone="muted">
                {copy.emptyDesc}
              </Text>
            </Column>
          </Surface>
        ) : (
          <Column gap={6}>
            {groups.map((group) => (
              <section key={group.category} id={`uses-${group.category}`} class="rin-uses-section">
                <Column gap={3}>
                  <Row align="center" justify="between" gap={2} class="rin-uses-section-head">
                    <Text as="h2" size="md" weight="semibold">
                      {group.label}
                    </Text>
                    <Text size="xs" tone="muted" class="rin-uses-count">
                      {String(group.items.length)}
                    </Text>
                  </Row>

                  <div class="rin-uses-grid">
                    {group.items.map((item) => {
                      const safeUrl = item.url ? sanitizeHttpUrl(item.url) : null;
                      const safeImageUrl = item.imageUrl ? sanitizeImageUrl(item.imageUrl) : null;
                      return (
                        <Surface
                          key={item.id}
                          as="article"
                          variant="bordered"
                          padding="md"
                          class="rin-now-card rin-uses-card"
                        >
                          <div
                            class={
                              safeImageUrl
                                ? "rin-uses-card-body rin-uses-card-with-thumb"
                                : "rin-uses-card-body"
                            }
                          >
                            {safeImageUrl ? (
                              <img
                                src={safeImageUrl}
                                alt={item.name}
                                class="rin-uses-card-thumb"
                                loading="lazy"
                                decoding="async"
                              />
                            ) : null}
                            <Column gap={2} class="rin-uses-card-content">
                              <Row
                                align="start"
                                justify="between"
                                gap={2}
                                class="rin-uses-card-head"
                              >
                                {safeUrl ? (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="rin-uses-card-link"
                                  >
                                    <span class="rin-uses-card-title">{item.name}</span>
                                    <Icon icon={ExternalLink} size={13} class="rin-uses-ext-icon" />
                                  </a>
                                ) : (
                                  <span class="rin-uses-card-title">{item.name}</span>
                                )}
                              </Row>

                              {item.subtitle ? (
                                <p class="rin-uses-card-subtitle">{item.subtitle}</p>
                              ) : null}

                              {item.tags.length > 0 ? (
                                <div class="rin-uses-tags">
                                  {item.tags.map((tag, idx) => (
                                    <span key={`${tag}-${idx}`} class="rin-uses-tag">
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </Column>
                          </div>
                        </Surface>
                      );
                    })}
                  </div>
                </Column>
              </section>
            ))}
          </Column>
        )}
      </Column>
    </Container>
  );
}
