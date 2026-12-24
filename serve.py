"""Runs the site at http://localhost:8080. Browsers must check for changes on every load,
otherwise an edit can leave them mixing new pages with old scripts."""
import http.server
import socket


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    address_family = socket.AF_INET6
    request_queue_size = 128

    def server_bind(self):
        self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)  # plain IPv4 too, for phones
        super().server_bind()


print('http://localhost:8080', flush=True)
Server(('::', 8080), Handler).serve_forever()
