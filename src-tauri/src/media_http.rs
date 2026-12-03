//! A loopback HTTP endpoint for sounds and videos.
//!
//! Mostly for WebKitGTK which didn't support playing from asset urls correctly, and also fixes playing youtube videos

use std::convert::Infallible;
use std::net::{Ipv4Addr, TcpListener};
use std::sync::Arc;
use std::time::Duration;

use bytes::Bytes;
use http_body_util::Full;
use hyper::body::Incoming;
use hyper::header::HOST;
use hyper::service::service_fn;
use hyper::{HeaderMap, Method, Request, Response, StatusCode, Uri};
use hyper_util::rt::TokioIo;
use tauri::http::Request as AssetRequest;

use crate::engine::Engine;
use crate::logs;
use crate::media_protocol;

#[derive(Clone, Debug)]
pub struct Base {
    port: u16,
    token: String,
}

impl Base {
    pub fn url(&self) -> String {
        format!("http://127.0.0.1:{}/{}/", self.port, self.token)
    }

    pub fn embed_url(&self, video_id: &str) -> String {
        format!(
            "http://127.0.0.1:{}/{}/embed/{video_id}",
            self.port, self.token
        )
    }

    fn hosts(&self) -> [String; 2] {
        [
            format!("127.0.0.1:{}", self.port),
            format!("localhost:{}", self.port),
        ]
    }
}

fn token() -> String {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).expect("the system random source");
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn start(engine: Arc<Engine>) -> std::io::Result<Base> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    listener.set_nonblocking(true)?;
    let base = Base {
        port: listener.local_addr()?.port(),
        token: token(),
    };
    let serving = base.clone();
    tauri::async_runtime::spawn(async move {
        let listener = match tokio::net::TcpListener::from_std(listener) {
            Ok(listener) => listener,
            Err(error) => {
                logs::warn("media.http.listen", &[], Some(&error.to_string()));
                return;
            }
        };
        loop {
            let (stream, _) = match listener.accept().await {
                Ok(accepted) => accepted,
                Err(error) => {
                    logs::warn("media.http.accept", &[], Some(&error.to_string()));
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    continue;
                }
            };
            let engine = engine.clone();
            let base = serving.clone();
            tokio::spawn(async move {
                let service = service_fn(move |request: Request<Incoming>| {
                    let engine = engine.clone();
                    let base = base.clone();
                    async move {
                        let method = request.method().clone();
                        let uri = request.uri().clone();
                        let headers = request.headers().clone();
                        let response = tokio::task::spawn_blocking(move || {
                            answer(&engine, &base, &method, &uri, &headers)
                        })
                        .await
                        .unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR));
                        Ok::<_, Infallible>(for_http(response))
                    }
                });
                let _ = hyper::server::conn::http1::Builder::new()
                    .serve_connection(TokioIo::new(stream), service)
                    .await;
            });
        }
    });
    Ok(base)
}

fn status(code: StatusCode) -> Response<Vec<u8>> {
    Response::builder()
        .status(code)
        .body(Vec::new())
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

fn asset_id(id: &str) -> Option<&str> {
    if id.is_empty() || id.len() > 64 {
        return None;
    }
    id.chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-')
        .then_some(id)
}

/// Sends the frame on to the player
fn embed_page(video: &str) -> Response<Vec<u8>> {
    if !(6..=20).contains(&video.len())
        || !video
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return status(StatusCode::NOT_FOUND);
    }
    let html = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\">\
         <meta name=\"referrer\" content=\"strict-origin-when-cross-origin\">\
         <title>YouTube video</title></head><body><script>\
         location.replace(\"https://www.youtube-nocookie.com/embed/{video}\")</script>\
         </body></html>"
    );
    Response::builder()
        .status(StatusCode::OK)
        .header("content-type", "text/html; charset=utf-8")
        .header("cache-control", "no-store")
        .header("referrer-policy", "strict-origin-when-cross-origin")
        .header("x-content-type-options", "nosniff")
        .header(
            "content-security-policy",
            "default-src 'none'; script-src 'unsafe-inline'",
        )
        .body(html.into_bytes())
        .unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR))
}

/// Doesn't use network
fn answer(
    engine: &Engine,
    base: &Base,
    method: &Method,
    uri: &Uri,
    headers: &HeaderMap,
) -> Response<Vec<u8>> {
    let host = headers.get(HOST).and_then(|value| value.to_str().ok());
    if !host.is_some_and(|host| {
        base.hosts()
            .iter()
            .any(|own| own.eq_ignore_ascii_case(host))
    }) {
        return status(StatusCode::FORBIDDEN);
    }
    let Some((given, rest)) = uri
        .path()
        .strip_prefix('/')
        .and_then(|path| path.split_once('/'))
    else {
        return status(StatusCode::NOT_FOUND);
    };
    if given != base.token {
        return status(StatusCode::NOT_FOUND);
    }
    if let Some(video) = rest.strip_prefix("embed/") {
        return if method == Method::GET {
            embed_page(video)
        } else {
            status(StatusCode::METHOD_NOT_ALLOWED)
        };
    }
    let Some(id) = asset_id(rest) else {
        return status(StatusCode::NOT_FOUND);
    };
    let mut request = AssetRequest::builder()
        .method(method.clone())
        .uri(format!("lbasset://localhost/{id}"));
    *request.headers_mut().expect("a fresh request") = headers.clone();
    media_protocol::respond(engine, &request.body(Vec::new()).expect("a fresh request"))
}

fn for_http(response: Response<Vec<u8>>) -> Response<Full<Bytes>> {
    let (parts, body) = response.into_parts();
    Response::from_parts(parts, Full::new(Bytes::from(body)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::Engine;
    use crate::rpc::call;
    use crate::rpc::media::test_support::{upload, webm_bytes};
    use serde_json::json;

    fn base() -> Base {
        Base {
            port: 43210,
            token: "0123456789abcdef".to_string(),
        }
    }

    fn stored_video() -> (Arc<Engine>, crate::engine::TestDir, String, Vec<u8>) {
        let (engine, _host, dir) = Engine::for_test();
        call(&engine, "project.new", json!({}));
        let bytes = webm_bytes(5000);
        let id = upload(&engine, "clip.webm", "video/webm", &bytes)["id"]
            .as_str()
            .unwrap()
            .to_string();
        (engine, dir, id, bytes)
    }

    #[test]
    fn serves_ranges_to_the_local_host_with_the_token() {
        let (engine, _dir, id, bytes) = stored_video();
        let path = format!("/{}/{}", base().token, id);
        let request = Request::builder()
            .method(Method::GET)
            .uri(&path)
            .header(HOST, "127.0.0.1:43210")
            .header("Range", "bytes=100-199")
            .body(())
            .unwrap();
        let response = answer(
            &engine,
            &base(),
            request.method(),
            request.uri(),
            request.headers(),
        );
        assert_eq!(response.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(response.body().as_slice(), &bytes[100..200]);
        assert_eq!(
            response.headers().get("content-type").unwrap(),
            "video/webm"
        );
        assert_eq!(
            response.headers().get("content-range").unwrap(),
            "bytes 100-199/5000"
        );

        let request = Request::builder()
            .method(Method::GET)
            .uri(&path)
            .header(HOST, "localhost:43210")
            .body(())
            .unwrap();
        let whole = answer(
            &engine,
            &base(),
            request.method(),
            request.uri(),
            request.headers(),
        );
        assert_eq!(whole.status(), StatusCode::OK);
        assert_eq!(whole.body(), &bytes);
    }

    #[test]
    fn refuses_another_host_or_the_wrong_token() {
        let (engine, _dir, id, _bytes) = stored_video();
        let path = format!("/{}/{}", base().token, id);
        let request = |host: &str, path: &str| {
            Request::builder()
                .method(Method::GET)
                .uri(path)
                .header(HOST, host)
                .body(())
                .unwrap()
        };
        for (host, path) in [
            ("evil.example:43210", path.as_str()),
            ("127.0.0.1:43211", path.as_str()),
            ("127.0.0.1:43210", "/wrong-token"),
            ("127.0.0.1:43210", "/0123456789abcdef/no-such-asset"),
            ("127.0.0.1:43210", "/0123456789abcdef/"),
        ] {
            let request = request(host, path);
            let response = answer(
                &engine,
                &base(),
                request.method(),
                request.uri(),
                request.headers(),
            );
            assert!(
                response.status() == StatusCode::FORBIDDEN
                    || response.status() == StatusCode::NOT_FOUND,
                "{host} {path}: {}",
                response.status()
            );
        }
    }

    #[test]
    fn other_methods_keep_the_asset_protocols_answer() {
        let (engine, _dir, id, _bytes) = stored_video();
        let path = format!("/{}/{}", base().token, id);
        let request = Request::builder()
            .method(Method::POST)
            .uri(&path)
            .header(HOST, "127.0.0.1:43210")
            .body(())
            .unwrap();
        let response = answer(
            &engine,
            &base(),
            request.method(),
            request.uri(),
            request.headers(),
        );
        assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
    }

    #[test]
    fn a_url_appends_the_id_to_the_token() {
        assert_eq!(base().url(), "http://127.0.0.1:43210/0123456789abcdef/");
        assert_eq!(
            base().embed_url("dQw4w9WgXcQ"),
            "http://127.0.0.1:43210/0123456789abcdef/embed/dQw4w9WgXcQ"
        );
    }

    #[test]
    fn serves_the_player_page_from_the_loopback_address() {
        let (engine, _dir, _id, _bytes) = stored_video();
        let request = Request::builder()
            .method(Method::GET)
            .uri("/0123456789abcdef/embed/dQw4w9WgXcQ")
            .header(HOST, "127.0.0.1:43210")
            .body(())
            .unwrap();
        let response = answer(
            &engine,
            &base(),
            request.method(),
            request.uri(),
            request.headers(),
        );
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers().get("content-type").unwrap(),
            "text/html; charset=utf-8"
        );
        assert_eq!(
            response.headers().get("referrer-policy").unwrap(),
            "strict-origin-when-cross-origin"
        );
        let html = String::from_utf8(response.body().clone()).unwrap();
        assert!(
            html.contains(
                "location.replace(\"https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ\")"
            ),
            "{html}"
        );
    }

    #[test]
    fn refuses_a_player_page_that_is_not_a_video_id() {
        let (engine, _dir, _id, _bytes) = stored_video();
        for path in [
            "/0123456789abcdef/embed/tiny",
            "/0123456789abcdef/embed/%22%3E%3Cscript%3E",
            "/0123456789abcdef/embed/dQw4w9WgXcQ%20extra",
            "/wrong-token/embed/dQw4w9WgXcQ",
        ] {
            let request = Request::builder()
                .method(Method::GET)
                .uri(path)
                .header(HOST, "127.0.0.1:43210")
                .body(())
                .unwrap();
            let response = answer(
                &engine,
                &base(),
                request.method(),
                request.uri(),
                request.headers(),
            );
            assert_eq!(response.status(), StatusCode::NOT_FOUND, "{path}");
        }
    }

    #[test]
    fn serves_a_range_over_a_real_socket() {
        use std::io::{Read, Write};

        let (engine, _host, _dir) = Engine::for_test();
        call(&engine, "project.new", json!({}));
        let bytes = webm_bytes(5000);
        let id = upload(&engine, "clip.webm", "video/webm", &bytes)["id"]
            .as_str()
            .unwrap()
            .to_string();
        let server = start(engine).unwrap();
        let mut stream = std::net::TcpStream::connect((Ipv4Addr::LOCALHOST, server.port)).unwrap();
        write!(
            stream,
            "GET /{}/{} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nRange: bytes=10-19\r\nConnection: close\r\n\r\n",
            server.token, id, server.port
        )
        .unwrap();
        let mut response = Vec::new();
        stream.read_to_end(&mut response).unwrap();
        let split = response
            .windows(4)
            .position(|window| window == b"\r\n\r\n")
            .unwrap();
        let head = String::from_utf8_lossy(&response[..split]);
        assert!(head.starts_with("HTTP/1.1 206"), "{head}");
        assert!(head.contains("content-range: bytes 10-19/5000"), "{head}");
        assert_eq!(&response[split + 4..], &bytes[10..20]);
    }
}
