export class HttpError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
export const notFound = (what = "Not found.") => new HttpError(404, what);
export const conflict = (message) => new HttpError(409, message);
export const badRequest = (message) => new HttpError(400, message);
export const forbidden = (message) => new HttpError(403, message);
