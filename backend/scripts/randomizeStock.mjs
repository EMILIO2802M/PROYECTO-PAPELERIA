import sql from 'mssql';
import 'dotenv/config';

function parseBoolean(value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  return ['true', '1', 'yes', 'y'].includes(String(value).trim().toLowerCase());
}

function parseConnectionString(connectionString) {
  const normalized = connectionString.trim();
  const withoutProtocol = normalized.replace(/^sqlserver:\/\//i, '');
  const parts = withoutProtocol.split(';').filter(Boolean);
  const firstPart = parts.shift() || '';
  const config = {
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

  if (firstPart.includes(',')) {
    const [server, port] = firstPart.split(',');
    config.server = server;
    config.port = Number(port);
  }

  for (const part of parts) {
    const [rawKey, ...rawValueParts] = part.split('=');
    const key = rawKey.trim().toLowerCase();
    const value = rawValueParts.join('=').trim();

    if (!value) {
      continue;
    }

    if (key === 'database') {
      config.database = value;
      continue;
    }

    if (key === 'user' || key === 'user id') {
      config.user = value;
      continue;
    }

    if (key === 'password') {
      config.password = value;
      continue;
    }

    if (key === 'server' || key === 'data source') {
      config.server = value;
      continue;
    }

    if (key === 'port') {
      config.port = Number(value);
      continue;
    }

    if (key === 'encrypt') {
      config.options.encrypt = parseBoolean(value, false);
      continue;
    }

    if (key === 'trustservercertificate') {
      config.options.trustServerCertificate = parseBoolean(value, true);
    }
  }

  return config;
}

const db = await new sql.ConnectionPool(parseConnectionString(process.env.DATABASE_URL)).connect();

function rnd(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

(async () => {
  try {
    const products = await db.request().query('SELECT id, codigoSku AS sku, nombre AS name, paquetesPorCaja AS packsPerBox FROM Producto');
    const rows = products.recordset || [];
    console.log(`Found ${rows.length} products, updating stocks...`);

    for (const p of rows) {
      // set random number of BOXES between min and max, keep packs = 0
      const boxes = rnd(30, 50);
      const packs = 0;

      await db.request()
        .input('boxes', sql.Int, boxes)
        .input('packs', sql.Int, packs)
        .input('updatedAt', sql.DateTime2, new Date().toISOString())
        .input('id', sql.NVarChar(64), p.id)
        .query('UPDATE Producto SET cajasStock = @boxes, paquetesStock = @packs, actualizadoEn = @updatedAt WHERE id = @id');
      console.log(`${p.sku} -> boxes ${boxes} boxes + ${packs} packs`);
    }

    console.log('Stock randomization complete.');
    await db.close();
  } catch (err) {
    console.error('Error:', err);
    await db.close();
    process.exit(1);
  }
})();
