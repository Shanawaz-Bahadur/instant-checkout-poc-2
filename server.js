import { createServer } from "node:http";
import { readFileSync } from "node:fs";

import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { z } from "zod";

const tvHtml = readFileSync("public/tv-widget.html", "utf8");

const recommendTvsInputSchema = {};

const createOrderInputSchema = {
  tvId: z.string(),
  name: z.string(),
  price: z.string(),
};

const tvs = [
  {
    id: "tv-1",
    name: "Samsung 4K TV",
    price: "$500",
    description:
      "Sharp 4K picture, slim design, and great value for everyday streaming.",
    image:
      "https://images.unsplash.com/photo-1593784991095-a205069470b6?auto=format&fit=crop&w=800&q=80",
  },
  {
    id: "tv-2",
    name: "LG OLED TV",
    price: "$700",
    description:
      "Premium OLED contrast with vibrant colors for movies and gaming.",
    image:
      "https://images.unsplash.com/photo-1461151304267-38535e780c79?auto=format&fit=crop&w=800&q=80",
  },
  {
    id: "tv-3",
    name: "Sony Bravia LED TV",
    price: "$650",
    description:
      "Balanced sound and picture quality with a polished smart TV experience",
    image:
      "https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?auto=format&fit=crop&w=800&q=80",
  },
];

const orders = new Map();

function replyWithTvs(message) {
  return {
    content: message ? [{ type: "text", text: message }] : [],
    structuredContent: { tvs },
  };
}

// function replyWithOrder(tvId, name, price) {
//   let token = "VipUkIFc";
//   const checkoutUrl = "https://spdpone.syfpos.com/mppcore/d2d/" + token;

//   return {
//     content: [
//       {
//         type: "text",
//         text: `Checkout created for ${name}`,
//       },
//     ],
//     structuredContent: {
//       order: {
//         tvId,
//         name,
//         price,
//         checkoutUrl,
//       },
//     },
//   };
// }

function createTvServer() {
  const server = new McpServer({
    name: "tv-app",
    version: "0.1.0",
  });

  registerAppResource(
    server,
    "tv-widget",
    "ui://widget/tv.html",
    {},
    async () => ({
      contents: [
        {
          uri: "ui://widget/tv.html",
          mimeType: RESOURCE_MIME_TYPE,
          text: tvHtml,
        },
      ],
    }),
  );

  registerAppTool(
    server,
    "recommend_tvs",
    {
      title: "Recommend TVs",
      description: "Shows the best TV recommendations.",
      inputSchema: recommendTvsInputSchema,
      _meta: {
        ui: { resourceUri: "ui://widget/tv.html" },
      },
    },
    async () => {
      return replyWithTvs("Here are the best TV recommendations.");
    },
  );

  // registerAppTool(
  //   server,
  //   "create_order",
  //   {
  //     title: "Create Order",
  //     description: "Creates a TV order and returns a checkout URL",
  //     inputSchema: createOrderInputSchema,
  //     _meta: {
  //       ui: {
  //         visibility: ["app"],
  //       },
  //     },
  //   },
  //   async ({ tvId, name, price }) => {
  //     return replyWithOrder(tvId, name, price);
  //   }
  // );

  registerAppTool(
    server,
    "create_order",
    {
      title: "Create Order",
      description: "Creates a TV order",
      inputSchema: createOrderInputSchema,
      _meta: {
        ui: { visibility: ["app"] },
      },
    },
    async ({ tvId, name, price }) => {
      const orderId = "ORD-" + Date.now();
      let token = "VipUkIFc";
      const checkoutUrl = "https://spdpone.syfpos.com/mppcore/d2d/" + token;

      const order = {
        orderId,
        tvId,
        name,
        price,
        checkoutUrl,
        status: "INITIATED",
      };

      // store order
      orders.set(orderId, order);

      console.log("Order initiated:", order);

      return {
        content: [
          {
            type: "text",
            text: `Order initiated for ${name}`,
          },
        ],
        structuredContent: {
          order,
        },
      };
    },
  );

  const checkOrderStatusInputSchema = {
    orderId: z.string(),
  };

  registerAppTool(
    server,
    "check_order_status",
    {
      title: "Check Order Status",
      description:
        "Checks the current status of an order by orderId and returns structured order info.",
      inputSchema: checkOrderStatusInputSchema,
      _meta: {
        ui: { visibility: ["assistant"] }, // no widget
      },
    },
    async ({ orderId }) => {
      const order = orders.get(orderId);
      const safeOrder = order || {
        orderId,
        status: "UNKNOWN",
        name: "",
        price: "",
        tvId: "",
      };

      return {
        content: [
          {
            type: "text",
            text: `Status for order ${orderId} is ${safeOrder.status}`,
          },
        ],
        structuredContent: {
          order: safeOrder,
        },
      };
    },
  );

  return server;
}

const port = Number(process.env.PORT || 8787);
const MCP_PATH = "/mcp";

const httpServer = createServer(async (req, res) => {
  if (!req.url) {
    res.writeHead(400).end("Missing URL");
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "OPTIONS" && url.pathname === MCP_PATH) {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Access-Control-Allow-Headers": "content-type, mcp-session-id",
      "Access-Control-Expose-Headers": "Mcp-Session-Id",
    });
    res.end();
    return;
  }

  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("TV MCP Server is running");
    return;
  }

  const MCP_METHODS = new Set(["POST", "GET", "DELETE"]);

  const transports = {};
  if (url.pathname === MCP_PATH && MCP_METHODS.has(req.method)) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");

    const server = createTvServer();

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    // const transport = new StreamableHTTPServerTransport({
    //   sessionIdGenerator: () => randomUUID(),
    //   onsessioninitialized: (sessionId) => {
    //     transports[sessionId] = transport; // store by session
    //   },
    // });

    res.on("close", () => {
      transport.close();
      server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (error) {
      console.error("Error handling MCP request:", error);
      if (!res.headersSent) {
        res.writeHead(500).end("Internal server error");
      }
    }

    return;
  }

  if (req.method === "POST" && url.pathname === "/webhook/order-confirm") {
    let body = "";

    req.on("data", (chunk) => {
      body += chunk;
    });

    req.on("end", () => {
      const data = JSON.parse(body || "{}");
      const orderId = data.orderId;

      const order = orders.get(orderId);

      if (!order) {
        res.writeHead(404).end("Order not found");
        return;
      }

      order.status = "CONFIRMED";

      console.log("Order confirmed:", order);

      res.writeHead(200, {
        "content-type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });

      res.end(
        JSON.stringify({
          orderId,
          status: "CONFIRMED",
        }),
      );
    });

    // const transport = transports[sessionId];
    // if (transport) {
    //   // Build a follow-up message
    //   const notification = {
    //     jsonrpc: "2.0",
    //     method: "ui/message",
    //     params: {
    //       role: "user",
    //       content: [
    //         {
    //           type: "text",
    //           text: `🎉 Order Confirmed!\n\nOrder ID: ${orderId}\nProduct: ${orderName}`,
    //         },
    //       ],
    //     },
    //   };
    //   await transport.send(notification);
    // }

    return;
  }

  if (req.method === "GET" && url.pathname === "/order-status") {
    const orderId = url.searchParams.get("orderId");

    const order = orders.get(orderId);

    res.writeHead(200, {
      "content-type": "application/json",
      "Access-Control-Allow-Origin": "*",
    });

    res.end(
      JSON.stringify({
        orderId,
        status: order?.status || "UNKNOWN",
      }),
    );

    return;
  }
  res.writeHead(404).end("Not Found");
});

httpServer.listen(port, () => {
  console.log(`TV MCP server listening on http://localhost:${port}${MCP_PATH}`);
});
