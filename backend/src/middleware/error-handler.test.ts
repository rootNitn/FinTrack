import { errorHandler } from "./error-handler";
import { Prisma } from "@prisma/client";
import { MulterError } from "multer";

describe("errorHandler", () => {
  it("hides raw Prisma validation details from API responses", () => {
    const req = {} as any;
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    } as any;
    const next = jest.fn();

    const err = new Prisma.PrismaClientValidationError("Invalid prisma.user.findUnique() invocation", {
      clientVersion: "5.22.0",
    });

    errorHandler(err, req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "Something went wrong while processing your request.",
    });
  });

  const respond = (err: unknown) => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() } as any;
    errorHandler(err, {} as any, res, jest.fn());
    return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
  };

  it("maps an oversized upload to 413 instead of 500", () => {
    const { status, body } = respond(new MulterError("LIMIT_FILE_SIZE"));
    expect(status).toBe(413);
    expect(body.message).toContain("too large");
  });

  it("maps other upload errors to 400", () => {
    expect(respond(new MulterError("LIMIT_UNEXPECTED_FILE")).status).toBe(400);
  });

  it("maps body-parser client errors (bad JSON, payload too large) to their 4xx status", () => {
    const malformed = Object.assign(new SyntaxError("Unexpected token } in JSON"), { status: 400, expose: true });
    expect(respond(malformed)).toEqual({ status: 400, body: { success: false, message: "Malformed request body" } });

    const tooBig = Object.assign(new Error("request entity too large"), { status: 413, statusCode: 413, expose: true });
    expect(respond(tooBig).status).toBe(413);
  });

  it("still reports unexpected errors as 500", () => {
    expect(respond(new Error("boom")).status).toBe(500);
  });
});
