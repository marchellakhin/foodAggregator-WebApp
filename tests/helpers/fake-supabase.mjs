import { randomUUID } from "node:crypto";

function cloneRow(row) {
  return row ? { ...row } : row;
}

function normalizeLikePattern(pattern) {
  return String(pattern ?? "")
    .trim()
    .replace(/^%/, "")
    .replace(/%$/, "");
}

function compareValues(left, right) {
  if (left === right) {
    return 0;
  }

  if (left === null || left === undefined) {
    return 1;
  }

  if (right === null || right === undefined) {
    return -1;
  }

  if (typeof left === "number" && typeof right === "number") {
    return left - right;
  }

  return String(left).localeCompare(String(right));
}

export function createFakeSupabase({ tables = {}, rpc, onInsert } = {}) {
  const data = {};
  const calls = [];

  for (const [table, rows] of Object.entries(tables)) {
    data[table] = rows.map((row) => ({ ...row }));
  }

  function rowsFor(table) {
    if (!data[table]) {
      data[table] = [];
    }

    return data[table];
  }

  function from(table) {
    const state = {
      filters: [],
      orders: [],
      limit: null,
      range: null,
      select: null,
      mutation: null,
    };

    function matches(row) {
      return state.filters.every((filter) => {
        if (filter.type === "eq") {
          return row[filter.column] === filter.value;
        }

        if (filter.type === "neq") {
          return row[filter.column] !== filter.value;
        }

        if (filter.type === "in") {
          return filter.values.includes(row[filter.column]);
        }

        if (filter.type === "or") {
          const patterns = [
            ...String(filter.expression).matchAll(/(\w+)\.ilike\.([^,]+)/g),
          ];

          if (patterns.length === 0) {
            return true;
          }

          return patterns.some(([, column, pattern]) => {
            const needle = normalizeLikePattern(pattern).toLowerCase();
            return String(row[column] ?? "").toLowerCase().includes(needle);
          });
        }

        return true;
      });
    }

    function executeSelect() {
      let rows = rowsFor(table).filter(matches).map(cloneRow);

      for (const order of state.orders) {
        rows.sort((left, right) => {
          const result = compareValues(left[order.column], right[order.column]);
          return order.ascending === false ? -result : result;
        });
      }

      const count = rows.length;

      if (state.range) {
        rows = rows.slice(state.range.from, state.range.to + 1);
      } else if (state.limit !== null) {
        rows = rows.slice(0, state.limit);
      }

      return { data: rows, error: null, count };
    }

    function executeMutation() {
      const mutation = state.mutation;

      if (mutation.type === "insert") {
        const values = Array.isArray(mutation.values)
          ? mutation.values
          : [mutation.values];
        const tableRows = rowsFor(table);

        if (typeof onInsert === "function") {
          const error = onInsert(table, values, tableRows);

          if (error) {
            return { data: null, error, count: 0 };
          }
        }

        const now = new Date().toISOString();
        const inserted = values.map((value) => {
          const row = {
            id: randomUUID(),
            created_at: now,
            updated_at: now,
            ...value,
          };

          tableRows.push(row);
          return cloneRow(row);
        });

        return {
          data: inserted.length === 1 ? inserted[0] : inserted,
          error: null,
          count: inserted.length,
        };
      }

      if (mutation.type === "update") {
        const targets = rowsFor(table).filter(matches);

        for (const target of targets) {
          Object.assign(target, mutation.values);
        }

        return {
          data: targets.map(cloneRow),
          error: null,
          count: targets.length,
        };
      }

      if (mutation.type === "delete") {
        const rows = rowsFor(table);
        const targets = rows.filter(matches);
        const remaining = rows.filter((row) => !matches(row));
        data[table] = remaining;

        return {
          data: targets.map(cloneRow),
          error: null,
          count: targets.length,
        };
      }

      return { data: null, error: null, count: 0 };
    }

    function execute() {
      return state.mutation ? executeMutation() : executeSelect();
    }

    const query = {
      select(columns, options) {
        state.select = { columns, options };
        calls.push({ table, method: "select", columns, options });
        return query;
      },

      insert(values) {
        state.mutation = { type: "insert", values };
        calls.push({ table, method: "insert", values });
        return query;
      },

      update(values) {
        state.mutation = { type: "update", values };
        calls.push({ table, method: "update", values });
        return query;
      },

      delete() {
        state.mutation = { type: "delete" };
        calls.push({ table, method: "delete" });
        return query;
      },

      eq(column, value) {
        state.filters.push({ type: "eq", column, value });
        calls.push({ table, method: "eq", column, value });
        return query;
      },

      neq(column, value) {
        state.filters.push({ type: "neq", column, value });
        calls.push({ table, method: "neq", column, value });
        return query;
      },

      in(column, values) {
        state.filters.push({ type: "in", column, values });
        calls.push({ table, method: "in", column, values });
        return query;
      },

      or(expression) {
        state.filters.push({ type: "or", expression });
        calls.push({ table, method: "or", expression });
        return query;
      },

      order(column, options = {}) {
        state.orders.push({
          column,
          ascending: options.ascending !== false,
        });
        calls.push({ table, method: "order", column, options });
        return query;
      },

      limit(value) {
        state.limit = value;
        calls.push({ table, method: "limit", value });
        return query;
      },

      range(from, to) {
        state.range = { from, to };
        calls.push({ table, method: "range", from, to });
        return query;
      },

      async single() {
        const result = execute();

        if (result.error) {
          return { ...result, data: null };
        }

        const row = Array.isArray(result.data)
          ? result.data[0] ?? null
          : result.data;

        if (!row) {
          return {
            data: null,
            error: { code: "PGRST116", message: "No rows found" },
          };
        }

        return { ...result, data: row };
      },

      async maybeSingle() {
        const result = execute();
        const row = Array.isArray(result.data)
          ? result.data[0] ?? null
          : result.data;

        return { ...result, data: row };
      },

      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };

    return query;
  }

  return {
    calls,
    records: data,

    from,

    rpc(name, args) {
      calls.push({ method: "rpc", name, args });

      if (!rpc) {
        return Promise.resolve({
          data: null,
          error: { code: "42883", message: "RPC not configured" },
        });
      }

      return Promise.resolve(rpc(name, args));
    },
  };
}
