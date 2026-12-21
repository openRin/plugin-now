/** @jsxImportSource @openrin/jsx */
import { raw, type SsrNode } from "@openrin/jsx";
import { Column, Container, Icon, Row, Surface, Text } from "@openrin/ui/ssr";
import { ArrowRight, ChevronDown, Clock, MapPin } from "lucide";
import { getNowPublicCopy } from "../i18n/public.ts";
import { localizeNowPath } from "../lib/paths.ts";
import type { NowProfileDTO, NowSnapshotDTO } from "../lib/types.ts";
import { sanitizeImageUrl } from "../lib/url-guard.ts";

export interface NowPageData {
  profile: NowProfileDTO | null;
  renderedNoteHtml: string;
  snapshots: NowSnapshotDTO[];
}

function formatDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso.slice(0, 10);
  return new Date(ms).toISOString().slice(0, 10);
}

function formatTemplate(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ""));
}

export function renderNowContent(
  data: NowPageData,
  locale: string,
  defaultLocale?: string,
): SsrNode {
  const copy = getNowPublicCopy(locale);
  const profile = data.profile;
  const usesHref = localizeNowPath("/uses", locale, defaultLocale);
  const safeImages = (profile?.images ?? [])
    .map((src) => sanitizeImageUrl(src))
    .filter((src): src is string => Boolean(src));
  const hasProfile = Boolean(
    profile &&
      (profile.emoji ||
        profile.statusText ||
        profile.location ||
        data.renderedNoteHtml ||
        safeImages.length > 0 ||
        profile.sections.length > 0),
  );

  return (
    <Container size="md">
      <Column gap={5} class="rin-now-page">
        <Row align="start" justify="between" gap={4} wrap class="rin-now-header">
          <Row align="start" gap={3} class="rin-now-header-main">
            {profile?.emoji ? (
              <span class="rin-now-emoji" aria-hidden="true">
                {profile.emoji}
              </span>
            ) : null}
            <Column gap={1} class="rin-now-heading">
              <Text as="h1" size="xl" weight="bold">
                {copy.title}
              </Text>
              {profile?.statusText?.trim() ? (
                <Text size="sm" class="rin-now-status">
                  {profile.statusText}
                </Text>
              ) : null}
              {profile && (profile.location || profile.updatedAt) ? (
                <Row gap={3} align="center" wrap class="rin-now-meta">
                  {profile.location ? (
                    <span class="rin-now-meta-item">
                      <Icon icon={MapPin} size={13} />
                      <span>{profile.location}</span>
                    </span>
                  ) : null}
                  {profile.updatedAt ? (
                    <span class="rin-now-meta-item">
                      <Icon icon={Clock} size={13} />
                      <time datetime={profile.updatedAt}>
                        {formatTemplate(copy.updatedPrefix, {
                          date: formatDate(profile.updatedAt),
                        })}
                      </time>
                    </span>
                  ) : null}
                </Row>
              ) : null}
            </Column>
          </Row>

          <a href={usesHref} class="rin-now-nav-pill">
            <span>{copy.usesLink}</span>
            <Icon icon={ArrowRight} size={14} />
          </a>
        </Row>

        {!hasProfile ? (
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
          <Column gap={5}>
            {safeImages.length === 1 ? (
              <figure class="rin-now-photo-single">
                <img
                  src={safeImages[0]}
                  alt={profile?.statusText || copy.title}
                  loading="lazy"
                  decoding="async"
                />
              </figure>
            ) : safeImages.length > 1 ? (
              <div class="rin-now-photos-grid" data-count={String(safeImages.length)}>
                {safeImages.map((src, idx) => (
                  <figure key={`${src}-${idx}`} class="rin-now-photo-item">
                    <img
                      src={src}
                      alt={`${profile?.statusText || copy.title} (${idx + 1})`}
                      loading="lazy"
                      decoding="async"
                    />
                  </figure>
                ))}
              </div>
            ) : null}

            {profile && profile.sections.length > 0 ? (
              <div class="rin-now-sections-grid">
                {profile.sections.map((section, idx) => (
                  <Surface
                    key={`${section.title}-${idx}`}
                    as="section"
                    variant="bordered"
                    padding="md"
                    class="rin-now-card"
                  >
                    <Column gap={3}>
                      <Text as="h2" size="sm" weight="semibold" class="rin-now-card-title">
                        {section.title}
                      </Text>
                      {section.items.length > 0 ? (
                        <ul class="rin-now-card-list">
                          {section.items.map((item, itemIdx) => (
                            <li key={itemIdx} class="rin-now-card-item">
                              {item}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </Column>
                  </Surface>
                ))}
              </div>
            ) : null}

            {data.renderedNoteHtml ? (
              <Surface
                as="section"
                variant="bordered"
                padding="lg"
                class="rin-now-card rin-now-note"
              >
                <div class="rin-now-prose">{raw(data.renderedNoteHtml)}</div>
              </Surface>
            ) : null}
          </Column>
        )}

        {data.snapshots.length > 0 ? (
          <details class="rin-now-snapshots">
            <summary class="rin-now-snapshots-summary">
              <span class="rin-now-snapshots-heading">
                <span>{copy.snapshotsTitle}</span>
                <span class="rin-now-snapshots-count">
                  {formatTemplate(copy.snapshotsCount, { count: data.snapshots.length })}
                </span>
              </span>
              <Icon icon={ChevronDown} size={16} class="rin-now-snapshots-chevron" />
            </summary>

            <ol class="rin-now-snapshots-list">
              {data.snapshots.map((snap) => (
                <li key={snap.id} class="rin-now-snapshot-item">
                  <Row align="center" justify="between" gap={3} wrap class="rin-now-snapshot-head">
                    <Row align="center" gap={2} class="rin-now-snapshot-title-row">
                      {snap.emoji ? <span aria-hidden="true">{snap.emoji}</span> : null}
                      <span class="rin-now-snapshot-text">{snap.statusText || copy.title}</span>
                    </Row>
                    <time datetime={snap.createdAt} class="rin-now-snapshot-date">
                      {formatDate(snap.createdAt)}
                    </time>
                  </Row>
                  {snap.location ? (
                    <span class="rin-now-snapshot-location">{snap.location}</span>
                  ) : null}
                  {snap.sections.length > 0 ? (
                    <div class="rin-now-snapshot-tags">
                      {snap.sections.map((sec, idx) => (
                        <span key={`${sec.title}-${idx}`} class="rin-now-snapshot-chip">
                          {sec.title}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </Column>
    </Container>
  );
}
