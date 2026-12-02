import { BadRequestException, Controller, Get, NotFoundException, Query, Param, ServiceUnavailableException } from '@nestjs/common';
import { getDatabasePool } from './database.pool.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PAGE_SIZE = 50;

@Controller('catalog/games')
export class GameCatalogController {
  private pool() {
    return getDatabasePool('Game catalog database is not configured.');
  }

  @Get()
  async list(
    @Query('q') query?: string | string[],
    @Query('subject') subject?: string | string[],
    @Query('page') pageValue?: string | string[],
    @Query('page_size') pageSizeValue?: string | string[],
    @Query('sort') sortValue?: string | string[],
  ) {
    if (query !== undefined && (typeof query !== 'string' || query.trim().length > 120 || query.includes('\0'))) {
      throw new BadRequestException('Search query must be 120 characters or fewer.');
    }
    if (subject !== undefined && (typeof subject !== 'string' || !/^[\p{L}\p{N} _-]{1,48}$/u.test(subject.trim()))) {
      throw new BadRequestException('Subject filter is invalid.');
    }
    if (pageValue !== undefined && typeof pageValue !== 'string') throw new BadRequestException('page must be a single value.');
    if (pageSizeValue !== undefined && typeof pageSizeValue !== 'string') throw new BadRequestException('page_size must be a single value.');
    if (sortValue !== undefined && (typeof sortValue !== 'string' || !['newest', 'title_asc'].includes(sortValue))) {
      throw new BadRequestException('sort must be newest or title_asc.');
    }
    const sort = sortValue ?? 'newest';
    const page = this.parsePositiveInteger(pageValue, 1, 1_000_000, 'page');
    const pageSize = this.parsePositiveInteger(pageSizeValue, 20, MAX_PAGE_SIZE, 'page_size');
    const offset = (page - 1) * pageSize;
    const search = query?.trim() || null;
    const subjectTag = subject?.trim() || null;

    try {
      const result = await this.pool().query(
        `SELECT g.game_id, g.title, g.summary, g.description, g.audience,
                g.learning_goals, g.subject_tags,
                st.display_name AS studio_name,
                published_version.version_no,
                published_version.published_at
           FROM public.games g
           JOIN public.studios st ON st.studio_id = g.studio_id
           JOIN LATERAL (
             SELECT v.version_no, v.published_at
               FROM public.game_versions v
              WHERE v.game_id = g.game_id AND v.status = 'published'
              ORDER BY v.published_at DESC NULLS LAST, v.created_at DESC
              LIMIT 1
           ) published_version ON true
          WHERE g.status = 'published'
            AND ($1::text IS NULL OR g.title ILIKE '%' || $1 || '%'
                 OR COALESCE(g.summary, '') ILIKE '%' || $1 || '%'
                 OR COALESCE(g.description, '') ILIKE '%' || $1 || '%'
                 OR g.learning_goals::text ILIKE '%' || $1 || '%')
            AND ($2::text IS NULL OR g.subject_tags @> jsonb_build_array($2::text))
          ORDER BY CASE WHEN $5 = 'title_asc' THEN g.title END ASC,
                   CASE WHEN $5 = 'newest' THEN published_version.published_at END DESC NULLS LAST,
                   g.game_id ASC
          LIMIT $3 OFFSET $4`,
        [search, subjectTag, pageSize, offset, sort],
      );
      const count = await this.pool().query(
        `SELECT count(*)::int AS total
           FROM public.games g
          WHERE g.status = 'published'
            AND EXISTS (SELECT 1 FROM public.game_versions v
                         WHERE v.game_id = g.game_id AND v.status = 'published')
            AND ($1::text IS NULL OR g.title ILIKE '%' || $1 || '%'
                 OR COALESCE(g.summary, '') ILIKE '%' || $1 || '%'
                 OR COALESCE(g.description, '') ILIKE '%' || $1 || '%'
                 OR g.learning_goals::text ILIKE '%' || $1 || '%')
            AND ($2::text IS NULL OR g.subject_tags @> jsonb_build_array($2::text))`,
        [search, subjectTag],
      );
      const total = Number(count.rows[0]?.total ?? 0);
      return {
        items: result.rows,
        pagination: { page, page_size: pageSize, total, total_pages: Math.ceil(total / pageSize) },
      };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException('Could not load the published game catalog.');
    }
  }

  @Get('subjects')
  async listSubjects() {
    try {
      const result = await this.pool().query(
        `SELECT tag AS subject, count(DISTINCT g.game_id)::int AS game_count
           FROM public.games g
           JOIN public.game_versions v ON v.game_id = g.game_id AND v.status = 'published'
           CROSS JOIN LATERAL jsonb_array_elements_text(
             CASE WHEN jsonb_typeof(g.subject_tags) = 'array' THEN g.subject_tags ELSE '[]'::jsonb END
           ) AS tags(tag)
          WHERE g.status = 'published' AND length(trim(tag)) BETWEEN 1 AND 48
          GROUP BY tag
          ORDER BY count(DISTINCT g.game_id) DESC, tag ASC
          LIMIT 100`,
      );
      return { items: result.rows };
    } catch {
      throw new ServiceUnavailableException('Could not load published game subjects.');
    }
  }

  @Get(':gameId')
  async getById(@Param('gameId') gameId: string) {
    if (!UUID.test(gameId)) throw new BadRequestException('Game ID must be a UUID.');
    try {
      const result = await this.pool().query(
        `SELECT g.game_id, g.title, g.summary, g.description, g.audience,
                g.learning_goals, g.subject_tags,
                st.display_name AS studio_name,
                published_version.version_no,
                published_version.published_at
           FROM public.games g
           JOIN public.studios st ON st.studio_id = g.studio_id
           JOIN LATERAL (
             SELECT v.version_no, v.published_at
               FROM public.game_versions v
              WHERE v.game_id = g.game_id AND v.status = 'published'
              ORDER BY v.published_at DESC NULLS LAST, v.created_at DESC
              LIMIT 1
           ) published_version ON true
          WHERE g.game_id = $1::uuid AND g.status = 'published'`,
        [gameId],
      );
      if (!result.rows[0]) throw new NotFoundException('Published game not found.');
      return { game: result.rows[0] };
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException('Could not load this published game.');
    }
  }

  private parsePositiveInteger(value: string | undefined, fallback: number, max: number, name: string): number {
    if (value === undefined) return fallback;
    if (!/^[1-9][0-9]*$/.test(value)) throw new BadRequestException(`${name} must be a positive integer.`);
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed > max) {
      throw new BadRequestException(`${name} exceeds the allowed range.`);
    }
    return parsed;
  }
}
