import sql from "mssql";

import { env } from "../config/env.js";

type QueryParams = any[];

type NormalizedQuery = {
	text: string;
	params: string[];
};

let poolPromise: Promise<any> | null = null;

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
	if (value === undefined) {
		return fallback;
	}

	return ["true", "1", "yes", "y"].includes(value.trim().toLowerCase());
}

function parseConnectionString(connectionString: string): any {
	const normalized = connectionString.trim();
	const withoutProtocol = normalized.replace(/^sqlserver:\/\//i, "");
	const parts = withoutProtocol.split(";").filter(Boolean);
	const firstPart = parts.shift() ?? "";
	const config: any = {
		server: firstPart,
		database: undefined,
		user: undefined,
		password: undefined,
		options: {
			encrypt: false,
			trustServerCertificate: true
		}
	};

	const hostPortMatch = firstPart.match(/^(?<server>[^:@/\\]+):(?<port>\d+)$/);
	if (hostPortMatch?.groups) {
		config.server = hostPortMatch.groups.server;
		config.port = Number(hostPortMatch.groups.port);
	}

	const authorityMatch = firstPart.match(/^(?<user>[^:@/]+)(?::(?<password>[^@/]*))?@(?<server>[^:/\\]+)(?:\\(?<instance>[^:/\\]+))?(?::(?<port>\d+))?$/);
	if (authorityMatch?.groups) {
		config.user = authorityMatch.groups.user;
		config.password = authorityMatch.groups.password;
		config.server = authorityMatch.groups.server;

		if (authorityMatch.groups.instance) {
			config.options.instanceName = authorityMatch.groups.instance;
		}

		if (authorityMatch.groups.port) {
			config.port = Number(authorityMatch.groups.port);
		}
	} else if (firstPart.includes("\\")) {
		const [server, instanceName] = firstPart.split("\\");
		config.server = server;
		config.options.instanceName = instanceName;
	} else if (firstPart.includes(",")) {
		const [server, port] = firstPart.split(",");
		config.server = server;
		config.port = Number(port);
	}

	for (const part of parts) {
		const [rawKey, ...rawValueParts] = part.split("=");
		const key = rawKey.trim().toLowerCase();
		const value = rawValueParts.join("=").trim();

		if (!value) {
			continue;
		}

		if (key === "database" || key === "initial catalog") {
			config.database = value;
			continue;
		}

		if (key === "user" || key === "user id") {
			config.user = value;
			continue;
		}

		if (key === "password") {
			config.password = value;
			continue;
		}

		if (key === "server" || key === "data source") {
			config.server = value;
			continue;
		}

		if (key === "port") {
			config.port = Number(value);
			continue;
		}

		if (key === "encrypt") {
			config.options = config.options ?? {};
			config.options.encrypt = parseBoolean(value, false);
			continue;
		}

		if (key === "trustservercertificate") {
			config.options = config.options ?? {};
			config.options.trustServerCertificate = parseBoolean(value, true);
		}
	}

	return config;
}

function getPool(): Promise<any> {
	if (!poolPromise) {
		poolPromise = new sql.ConnectionPool(parseConnectionString(env.DATABASE_URL)).connect();
	}

	return poolPromise as Promise<any>;
}

function normalizeQuery(queryText: string): NormalizedQuery {
	let index = 0;
	const params: string[] = [];

	return {
		text: queryText.replace(/\?/g, () => {
			index += 1;
			const paramName = `p${index}`;
			params.push(paramName);
			return `@${paramName}`;
		}),
		params
	};
}

async function executeQuery(sqlText: string, params: QueryParams = []) {
	const pool = await getPool();
	const request = pool.request();
	const normalized = normalizeQuery(sqlText);

	normalized.params.forEach((paramName, index) => {
		request.input(paramName, params[index] ?? null);
	});

	return request.query(normalized.text);
}

export async function dbRun(sqlText: string, params: QueryParams = []): Promise<{ changes: number }> {
	const result = await executeQuery(sqlText, params);
	return {
		changes: Array.isArray(result.rowsAffected)
			? result.rowsAffected.reduce((total: number, current: number) => total + current, 0)
			: 0
	};
}

export async function dbGet(sqlText: string, params: QueryParams = []): Promise<any> {
	const result = await executeQuery(sqlText, params);
	return result.recordset?.[0] ?? null;
}

export async function dbAll(sqlText: string, params: QueryParams = []): Promise<any[]> {
	const result = await executeQuery(sqlText, params);
	return result.recordset || [];
}
