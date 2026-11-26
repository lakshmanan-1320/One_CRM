const getSummary = async (
  tenantPool,
  { startDate = null, endDate = null, recordScope = 'own', scopeUserId = null } = {}
) => {
  if (!tenantPool) {
    throw new Error('Tenant database connection is required');
  }

  const dateParams = [startDate, endDate, recordScope, scopeUserId];
  const visibleOwner = (column) => `${column} IN (
    SELECT visible.user_id FROM tenant_visible_user_ids($4::uuid, $3::text) AS visible(user_id)
  )`;

  const dateFilter = `
    ($1::date IS NULL OR created_at >= $1::date)
    AND
    ($2::date IS NULL OR created_at < ($2::date + INTERVAL '1 day'))
  `;

  const [
    leadsResult,
    dealsResult,
    tasksResult,
    pipelineStagesResult,
  ] = await Promise.all([
    tenantPool.query(
      `
        SELECT
          COUNT(*)::int AS total,
          COALESCE(
            (
              SELECT jsonb_object_agg(status, status_count)
              FROM (
                SELECT status, COUNT(*)::int AS status_count
                FROM leads
                WHERE ${dateFilter} AND ${visibleOwner('owner_user_id')}
                GROUP BY status
              ) AS lead_statuses
            ),
            '{}'::jsonb
          ) AS by_status
        FROM leads
        WHERE ${dateFilter} AND ${visibleOwner('owner_user_id')}
      `,
      dateParams
    ),

    tenantPool.query(
      `
        SELECT
          COUNT(*)::int AS total,
          COALESCE(SUM(amount), 0)::numeric AS total_amount,
          COALESCE(
            (
              SELECT jsonb_object_agg(status, status_count)
              FROM (
                SELECT status, COUNT(*)::int AS status_count
                FROM deals
                WHERE ${dateFilter} AND ${visibleOwner('owner_user_id')}
                GROUP BY status
              ) AS deal_statuses
            ),
            '{}'::jsonb
          ) AS by_status
        FROM deals
        WHERE ${dateFilter} AND ${visibleOwner('owner_user_id')}
      `,
      dateParams
    ),

    tenantPool.query(
      `
        SELECT
          COUNT(*)::int AS total,
          COALESCE(
            (
              SELECT jsonb_object_agg(status, status_count)
              FROM (
                SELECT status, COUNT(*)::int AS status_count
                FROM tasks
                WHERE ${dateFilter} AND ${visibleOwner('assigned_to')}
                GROUP BY status
              ) AS task_statuses
            ),
            '{}'::jsonb
          ) AS by_status
        FROM tasks
        WHERE ${dateFilter} AND ${visibleOwner('assigned_to')}
      `,
      dateParams
    ),

    tenantPool.query(
      `
        SELECT
          pd.pipeline_id,
          pd.name AS pipeline_name,
          ps.pipeline_stage_id,
          ps.name AS stage_name,
          ps.stage_order,
          COUNT(d.deal_id)::int AS total_deals,
          COALESCE(SUM(d.amount), 0)::numeric AS total_amount
        FROM pipeline_definitions pd
        INNER JOIN pipeline_stages ps
          ON ps.pipeline_id = pd.pipeline_id
        LEFT JOIN deals d
          ON d.stage_id = ps.pipeline_stage_id
          AND (
            $1::date IS NULL
            OR d.created_at >= $1::date
          )
          AND (
            $2::date IS NULL
            OR d.created_at < ($2::date + INTERVAL '1 day')
          )
          AND ${visibleOwner('d.owner_user_id')}
        WHERE pd.module_code = 'sales'
          AND pd.active = TRUE
          AND ps.active = TRUE
        GROUP BY
          pd.pipeline_id,
          pd.name,
          ps.pipeline_stage_id,
          ps.name,
          ps.stage_order
        ORDER BY
          pd.name,
          ps.stage_order
      `,
      dateParams
    ),
  ]);

  return {
    leads: leadsResult.rows[0],
    deals: dealsResult.rows[0],
    tasks: tasksResult.rows[0],
    pipelineStages: pipelineStagesResult.rows,
  };
};

module.exports = {
  getSummary,
};
