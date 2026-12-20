import ImageCharts from "./";
import pkg from "./package.json";
import fs from 'fs';
import http from 'http';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// CI user-agent to bypass rate limiting (set in CI environment)
const CI_USER_AGENT = process.env.IMAGE_CHARTS_USER_AGENT;

// Enterprise credentials for signed API tests (REQUIRED)
const ACCOUNT_ID = process.env.IMAGE_CHARTS_ACCOUNT_ID;
const SECRET_KEY = process.env.IMAGE_CHARTS_SECRET_KEY;

// Private Cloud configuration (REQUIRED)
const PRIVATE_CLOUD_DOMAIN = process.env.IMAGE_CHARTS_PRIVATE_CLOUD_DOMAIN;

// Fail fast if required environment variables are not set
if (!ACCOUNT_ID) {
  throw new Error('IMAGE_CHARTS_ACCOUNT_ID environment variable is required. Run: source .envrc');
}
if (!SECRET_KEY) {
  throw new Error('IMAGE_CHARTS_SECRET_KEY environment variable is required. Run: source .envrc');
}
if (!PRIVATE_CLOUD_DOMAIN) {
  throw new Error('IMAGE_CHARTS_PRIVATE_CLOUD_DOMAIN environment variable is required. Run: source .envrc');
}

// Helper to create ImageCharts with CI user-agent if set
const createImageCharts = (opts = {}) => {
  if (CI_USER_AGENT) {
    opts.userAgent = CI_USER_AGENT;
  }
  return ImageCharts(opts);
};

// Helper to create Enterprise ImageCharts (with signature)
const createEnterpriseImageCharts = (opts = {}) => {
  return createImageCharts({
    ...opts,
    secret: SECRET_KEY,
  });
};

// Helper to create Private Cloud ImageCharts
const createPrivateCloudImageCharts = (opts = {}) => {
  const url = new URL(PRIVATE_CLOUD_DOMAIN || 'https://example.com');
  return createImageCharts({
    ...opts,
    protocol: url.protocol.replace(':', ''),
    host: url.hostname,
    port: url.port ? parseInt(url.port, 10) : (url.protocol === 'https:' ? 443 : 80),
  });
};

describe("ImageCharts", () => {
  // Add 3000ms delay between tests to avoid 429 rate limiting
  beforeEach(() => delay(3000));
  it("works in ES6", () => {
    expect(typeof ImageCharts).toMatchInlineSnapshot(`"function"`);
  });

  it("works in CommonJS", () => {
    expect(typeof require("./")).toMatchInlineSnapshot(`"function"`);
  });

  describe("toURL", () => {
    it("works", () => {
      expect(
        ImageCharts().cht("p").chd("t:1,2,3").toURL()
      ).toMatchInlineSnapshot(
        `"https://image-charts.com/chart?cht=p&chd=t%3A1%2C2%2C3"`
      );
    });

    it("works port override", () => {
      expect(
        ImageCharts({port: 8080}).cht("p").chd("t:1,2,3").toURL()
      ).toMatchInlineSnapshot(
        `"https://image-charts.com:8080/chart?cht=p&chd=t%3A1%2C2%2C3"`
      );
    });

    it("exposes parameters and use them", () => {
      const ic = ImageCharts();
      const {chart, query} = Object.keys(ic.__proto__)
        .filter((method) => method.startsWith("c") || method.startsWith("ic"))
        .reduce((m, method_name) => {
          m.chart = m.chart[method_name]("plop");
          m.query.push(`${method_name}=plop`);
          return m;
        }, {chart: ic, query: []});

      expect(chart.toURL()).toMatchInlineSnapshot(
        `"https://image-charts.com/chart?${query.join('&')}"`
      );
    });

    it("adds a signature when icac and secrets are defined", () =>
      expect(
        ImageCharts({secret: "plop"})
          .cht("p")
          .chd("t:1,2,3")
          .chs("100x100")
          .icac("test_fixture")
          .toURL()
      ).toMatchInlineSnapshot(
        `"https://image-charts.com/chart?cht=p&chd=t%3A1%2C2%2C3&chs=100x100&icac=test_fixture&ichm=71bd93758b49ed28fdabd23a0ff366fe7bf877296ea888b9aaf4ede7978bdc8d"`
      ));
  });

  describe("toBuffer", () => {
    it("rejects if a chs is not defined", () =>
      expect(
        createImageCharts().cht("p").chd("t:1,2,3").toBuffer()
      ).rejects.toMatchInlineSnapshot(`[Error: "chs" is required]`));

    it("rejects if a icac is defined without ichm", () =>
      expect(
        createImageCharts()
          .cht("p")
          .chd("t:1,2,3")
          .chs("100x100")
          .icac("test_fixture")
          .toBuffer()
      ).rejects.toMatchInlineSnapshot(
        `[Error: The \`icac\` (ACCOUNT_ID) and \`ichm\` (HMAC-SHA256 request signature) query parameters must both be defined if specified. [Learn more](https://bit.ly/HMACENT)]`
      ));

    it("retry if there is a timeout reached", () =>
      ImageCharts({timeout: 1}) // 1ms
        .cht("p")
        .chd("t:1,2,3")
        .chs("100x100")
        .chan("1200")
        .toBuffer()
        .catch(err => {
          expect(err.attempts).toBe(3);
        }));

    it("rejects if timeout is reached", () =>
      expect(
        ImageCharts({timeout: 1}) // 1ms
          .cht("p")
          .chd("t:1,2,3")
          .chs("100x100")
          .chan("1200")
          .toBuffer()
      ).rejects.toMatchInlineSnapshot(
        `[Error: ETIMEDOUT]`
      ));


    it("works", () =>
      expect(
        createImageCharts().cht("p").chd("t:1,2,3").chs("2x2").toBuffer()
      ).resolves.toMatchSnapshot());

    it("forwards package_name/version as user-agent", () =>
      ImageCharts()
        .cht("p")
        .chd("t:1,2,3")
        .chs("10x10")
        .toBuffer()
        .then((buff) =>
          expect(buff._request.headers["User-Agent"]).toStrictEqual(
            `javascript-${pkg.name}/${pkg.version}`
          )
        ));

    it("forwards package_name/version (icac) as user-agent", () =>
      ImageCharts()
        .cht("p")
        .chd("t:1,2,3")
        .chs("10x10")
        .icac("MY_ACCOUNT_ID")
        .toBuffer()
        .catch((err) =>
          expect(err._request.headers["User-Agent"]).toStrictEqual(
            `javascript-${pkg.name}/${pkg.version} (MY_ACCOUNT_ID)`
          )
        ));
  });

  describe("toDataURI", () => {
    it("rejects if there was an error", () =>
      expect(
        createImageCharts().cht("p").chd("t:1,2,3").toDataURI()
      ).rejects.toMatchInlineSnapshot(`[Error: "chs" is required]`));

    it("works", () =>
      expect(
        createImageCharts().cht("p").chd("t:1,2,3").chs("2x2").toDataURI()
      ).resolves.toMatchInlineSnapshot(
        `"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAABmJLR0QA/wD/AP+gvaeTAAAAFUlEQVQIW2P8////fwYGBgYmEAECAD34BADggvMYAAAAAElFTkSuQmCC"`
      ));

    it("support gifs", () =>
      createImageCharts()
        .cht("p")
        .chd("t:1,2,3")
        .chan("100")
        .chs("2x2")
        .toDataURI()
        .then((data_uri) =>
          expect(data_uri.substring(0, 30)).toMatchInlineSnapshot(
            `"data:image/gif;base64,R0lGODlh"`
          )
        ));
  });

  describe("toFile", () => {
    it("rejects if there was an error", () =>
      expect(
        createImageCharts().cht("p").chd("t:1,2,3").toFile('/tmp/chart.png')
      ).rejects.toMatchInlineSnapshot(`[Error: "chs" is required]`));

    it("rejects when the path is invalid", () => {
      const file_path = '/__invalid_path/chart.png';
      return expect(createImageCharts()
        .cht("bvg").chd("t:1,2,3").chs("40x40")
        .toFile(file_path)).rejects.toBeDefined();
    });

    it("works", () => {
      const file_path = '/tmp/chart.png';
      return createImageCharts()
        .cht("bvg").chd("t:1,2,3").chs("40x40")
        .toFile(file_path)
        .then(() =>
          expect(fs.existsSync(file_path)).toBe(true)
        );
    });
  });

  describe("protocol", () => {
    it("expose the protocol", () => {
      expect(ImageCharts()._protocol).toMatchInlineSnapshot(`"https"`);
    });

    it("let protocol to be user-defined", () => {
      expect(ImageCharts({protocol: "http"})._protocol).toMatchInlineSnapshot(
        `"http"`
      );
    });
  });

  describe("host", () => {
    it("expose the host", () => {
      expect(ImageCharts()._host).toMatchInlineSnapshot(`"image-charts.com"`);
    });

    it("let host to be user-defined", () => {
      expect(
        ImageCharts({host: "on-premise-image-charts.com"})._host
      ).toMatchInlineSnapshot(`"on-premise-image-charts.com"`);
    });
  });

  describe("pathname", () => {
    it("expose the pathname", () => {
      expect(ImageCharts()._pathname).toMatchInlineSnapshot(`"/chart"`);
    });
  });

  describe("port", () => {
    it("expose the port", () => {
      expect(ImageCharts()._port).toMatchInlineSnapshot(`443`);
    });

    it("let port to be user-defined", () => {
      expect(ImageCharts({port: 8080})._port).toMatchInlineSnapshot(`8080`);
    });
  });

  describe("query", () => {
    it("expose the port", () => {
      expect(ImageCharts()._query).toMatchInlineSnapshot(`Object {}`);
    });

    it("expose the query", () => {
      expect(ImageCharts().cht("p").chd("t:1,2,3").icac("plop")._query)
        .toMatchInlineSnapshot(`
        Object {
          "chd": "t:1,2,3",
          "cht": "p",
          "icac": "plop",
        }
      `);
    });
  });
});

// ============================================================
// toBuffer HTTP behaviour against a local server (retry, timeout, errors)
// ============================================================

describe("toBuffer - HTTP behaviour", () => {
  const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  let server;
  let hits;
  let respond;

  beforeAll(() => new Promise(resolve => {
    server = http.createServer((req, res) => {
      hits += 1;
      respond(req, res, hits);
    });
    server.listen(0, '127.0.0.1', resolve);
  }));

  afterAll(() => new Promise(resolve => {
    server.closeAllConnections();
    server.close(resolve);
  }));

  beforeEach(() => {
    hits = 0;
  });

  const localImageCharts = (opts = {}) => ImageCharts({
    protocol: 'http',
    host: '127.0.0.1',
    port: server.address().port,
    ...opts,
  }).cht("p").chd("t:1,2,3").chs("2x2");

  it("retries on 5xx then resolves the image", () => {
    respond = (req, res, attempt) => {
      if (attempt < 3) {
        res.writeHead(503, 'Service Unavailable');
        return res.end();
      }
      res.writeHead(200, {'Content-Type': 'image/png'});
      res.end(PNG);
    };

    return localImageCharts().toBuffer({retryDelay: 10}).then(buffer => {
      expect(hits).toBe(3);
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.equals(PNG)).toBe(true);
      expect(buffer._response.statusCode).toBe(200);
      expect(buffer._response.headers['content-type']).toBe('image/png');
      expect(buffer._response.attempts).toBe(3);
    });
  });

  it("does not retry on 4xx", () => {
    respond = (req, res) => {
      res.writeHead(403, 'Forbidden', {'x-ic-error-code': 'IC_FORBIDDEN'});
      res.end();
    };

    return localImageCharts().toBuffer({retryDelay: 10}).then(
      () => { throw new Error('should have been rejected'); },
      err => {
        expect(hits).toBe(1);
        expect(err.message).toBe('IC_FORBIDDEN');
        expect(err.code).toBe('IC_FORBIDDEN');
        expect(err.statusCode).toBe(403);
        expect(err._response.statusMessage).toBe('Forbidden');
        expect(err._response.attempts).toBe(1);
      });
  });

  it("retries on 429 Too Many Requests", () => {
    respond = (req, res, attempt) => {
      if (attempt === 1) {
        res.writeHead(429, 'Too Many Requests');
        return res.end();
      }
      res.writeHead(200, {'Content-Type': 'image/png'});
      res.end(PNG);
    };

    return localImageCharts().toBuffer({retryDelay: 10}).then(buffer => {
      expect(hits).toBe(2);
      expect(buffer.equals(PNG)).toBe(true);
    });
  });

  it("rejects with ETIMEDOUT after maxAttempts when the server does not answer in time", () => {
    respond = () => {}; // never answer

    return localImageCharts({timeout: 50}).toBuffer({retryDelay: 10}).then(
      () => { throw new Error('should have been rejected'); },
      err => {
        expect(hits).toBe(3);
        expect(err.message).toBe('ETIMEDOUT');
        expect(err.code).toBe('ETIMEDOUT');
        expect(err.attempts).toBe(3);
      });
  });

  it("rejects with the validation messages and error code of a validation error", () => {
    respond = (req, res) => {
      res.writeHead(400, 'Bad Request', {
        'x-ic-error-code': 'IC_MISSING_ENTERPRISE_PARAMETER',
        'x-ic-error-validation': JSON.stringify([{message: '"chs" is required'}, {message: '"cht" is invalid'}]),
      });
      res.end();
    };

    return localImageCharts().toBuffer({retryDelay: 10}).then(
      () => { throw new Error('should have been rejected'); },
      err => {
        expect(hits).toBe(1);
        expect(err.message).toBe('"chs" is required\n"cht" is invalid');
        expect(err.code).toBe('IC_MISSING_ENTERPRISE_PARAMETER');
        expect(err.statusCode).toBe(400);
      });
  });

  it("retries on network errors and rejects with the socket error code", () => {
    const closed = http.createServer();
    return new Promise(resolve => closed.listen(0, '127.0.0.1', resolve))
      .then(() => {
        const port = closed.address().port;
        return new Promise(resolve => closed.close(resolve)).then(() => port);
      })
      .then(port => ImageCharts({protocol: 'http', host: '127.0.0.1', port})
        .cht("p").chd("t:1,2,3").chs("2x2")
        .toBuffer({retryDelay: 10}))
      .then(
        () => { throw new Error('should have been rejected'); },
        err => {
          expect(err.code).toBe('ECONNREFUSED');
          expect(err.attempts).toBe(3);
        });
  });

  it("honors maxAttempts and falls back on the status message", () => {
    respond = (req, res) => {
      res.writeHead(502, 'Bad Gateway');
      res.end();
    };

    return localImageCharts().toBuffer({maxAttempts: 1}).then(
      () => { throw new Error('should have been rejected'); },
      err => {
        expect(hits).toBe(1);
        expect(err.message).toBe('Bad Gateway');
        expect(err.code).toBe('Bad Gateway');
        expect(err.statusCode).toBe(502);
      });
  });

  it("calls a custom retryStrategy with the requestretry (err, response, body, options) arguments", () => {
    respond = (req, res, attempt) => {
      if (attempt === 1) {
        res.writeHead(429, 'Too Many Requests');
        return res.end('slow down');
      }
      res.writeHead(200, {'Content-Type': 'image/png'});
      res.end(PNG);
    };
    const calls = [];
    const retryStrategy = (err, response, body, options) => {
      calls.push({err, response, body, options});
      return Promise.resolve(response.statusCode === 429);
    };

    return localImageCharts().toBuffer({retryDelay: 10, retryStrategy}).then(buffer => {
      expect(hits).toBe(2);
      expect(buffer.equals(PNG)).toBe(true);
      expect(calls).toHaveLength(2);
      const [first] = calls;
      expect(first.err).toBeNull();
      expect(first.response.statusCode).toBe(429);
      expect(first.response.attempts).toBe(1);
      expect(first.body.toString()).toBe('slow down');
      expect(first.options.maxAttempts).toBe(3);
      expect(first.options.retryDelay).toBe(10);
    });
  });
});

// ============================================================
// Enterprise Mode Integration Tests (with signature)
// ============================================================

describe("Enterprise Mode - API Integration", () => {
  beforeEach(() => delay(3000));

  it("should return 200 for basic pie chart with signature", () =>
    createEnterpriseImageCharts()
      .cht("p")
      .chd("t:1,2,3")
      .chs("100x100")
      .icac(ACCOUNT_ID)
      .toBuffer()
      .then((buffer) => {
        expect(buffer.length).toBeGreaterThan(0);
      })
  , 15000);

  it("should return 200 for bar chart with signature", () =>
    createEnterpriseImageCharts()
      .cht("bvg")
      .chd("t:10,20,30")
      .chs("200x200")
      .icac(ACCOUNT_ID)
      .toBuffer()
      .then((buffer) => {
        expect(buffer.length).toBeGreaterThan(0);
      })
  , 15000);

  it("should return 200 for line chart with signature", () =>
    createEnterpriseImageCharts()
      .cht("lc")
      .chd("t:10,20,30,40")
      .chs("300x200")
      .icac(ACCOUNT_ID)
      .toBuffer()
      .then((buffer) => {
        expect(buffer.length).toBeGreaterThan(0);
      })
  , 15000);

  it("should return 200 for QR code with signature", () =>
    createEnterpriseImageCharts()
      .cht("qr")
      .chl("Hello World")
      .chs("150x150")
      .icac(ACCOUNT_ID)
      .toBuffer()
      .then((buffer) => {
        expect(buffer.length).toBeGreaterThan(0);
      })
  , 15000);

  it("should return valid data URI with signature", () =>
    createEnterpriseImageCharts()
      .cht("p")
      .chd("t:1,2,3")
      .chs("100x100")
      .icac(ACCOUNT_ID)
      .toDataURI()
      .then((dataUri) => {
        expect(dataUri).toMatch(/^data:image\/(png|gif);base64,/);
      })
  , 15000);

  it("should write to file with signature", () => {
    const filePath = '/tmp/enterprise-chart.png';
    return createEnterpriseImageCharts()
      .cht("p")
      .chd("t:1,2,3")
      .chs("100x100")
      .icac(ACCOUNT_ID)
      .toFile(filePath)
      .then(() => {
        expect(fs.existsSync(filePath)).toBe(true);
        fs.unlinkSync(filePath);
      });
  }, 15000);
});

// ============================================================
// Private Cloud Mode Integration Tests
// ============================================================

describe("Private Cloud Mode - API Integration", () => {
  beforeEach(() => delay(3000));

  it("should return 200 for basic pie chart", () =>
    createPrivateCloudImageCharts()
      .cht("p")
      .chd("t:1,2,3")
      .chs("100x100")
      .toBuffer()
      .then((buffer) => {
        expect(buffer.length).toBeGreaterThan(0);
      })
  , 15000);

  it("should return 200 for bar chart", () =>
    createPrivateCloudImageCharts()
      .cht("bvg")
      .chd("t:10,20,30")
      .chs("200x200")
      .toBuffer()
      .then((buffer) => {
        expect(buffer.length).toBeGreaterThan(0);
      })
  , 15000);

  it("should return 200 for line chart", () =>
    createPrivateCloudImageCharts()
      .cht("lc")
      .chd("t:10,20,30,40")
      .chs("300x200")
      .toBuffer()
      .then((buffer) => {
        expect(buffer.length).toBeGreaterThan(0);
      })
  , 15000);

  it("should return 200 for QR code", () =>
    createPrivateCloudImageCharts()
      .cht("qr")
      .chl("Hello World")
      .chs("150x150")
      .toBuffer()
      .then((buffer) => {
        expect(buffer.length).toBeGreaterThan(0);
      })
  , 15000);

  it("should return valid data URI", () =>
    createPrivateCloudImageCharts()
      .cht("p")
      .chd("t:1,2,3")
      .chs("100x100")
      .toDataURI()
      .then((dataUri) => {
        expect(dataUri).toMatch(/^data:image\/(png|gif);base64,/);
      })
  , 15000);

  it("should write to file", () => {
    const filePath = '/tmp/private-cloud-chart.png';
    return createPrivateCloudImageCharts()
      .cht("p")
      .chd("t:1,2,3")
      .chs("100x100")
      .toFile(filePath)
      .then(() => {
        expect(fs.existsSync(filePath)).toBe(true);
        fs.unlinkSync(filePath);
      });
  }, 15000);
});
