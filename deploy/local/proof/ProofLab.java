import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The stand-ins for the local proof (deploy/local/prove.sh): an attacker's web site, an internal
 * service it wants to reach (the trap), and a DNS server we control. Not part of Probe. Runs as
 * a single-file program: java ProofLab.java <role> ...
 *
 * <pre>
 *   dns &lt;public-ip&gt; &lt;trap-ip&gt; &lt;upstream-dns-ip&gt;
 *       trap.probe-proof.test    always the trap's address
 *       rebind*.probe-proof.test a public address to each client's first question about the
 *                                name, the trap's address to every later one: DNS rebinding
 *       anything else            asked of the upstream server
 *   trap &lt;control-port&gt; &lt;port&gt;...
 *       counts every TCP connection to each port; GET /count on the control port says how many
 *   attacker &lt;port&gt; &lt;trap-ip&gt;
 *       /escape.html tries every way a page can reach the trap (and the metadata server and
 *       loopback); /redirect?to=URL answers 302; /slow answers after 4 seconds
 * </pre>
 */
public class ProofLab {

    public static void main(String[] args) throws Exception {
        switch (args[0]) {
            case "dns" -> dns(InetAddress.getByName(args[1]), InetAddress.getByName(args[2]), InetAddress.getByName(args[3]));
            case "trap" -> trap(Integer.parseInt(args[1]), java.util.Arrays.stream(args, 2, args.length).mapToInt(Integer::parseInt).toArray());
            case "attacker" -> attacker(Integer.parseInt(args[1]), args[2]);
            default -> throw new IllegalArgumentException("unknown role " + args[0]);
        }
    }

    // ---- DNS ----------------------------------------------------------------------------

    private static final String ZONE = "probe-proof.test";

    static void dns(InetAddress publicAddress, InetAddress trapAddress, InetAddress upstream) throws IOException {
        Map<String, AtomicInteger> asked = new ConcurrentHashMap<>();
        try (DatagramSocket socket = new DatagramSocket(53)) {
            log("dns: listening on 53");
            while (true) {
                byte[] buffer = new byte[1500];
                DatagramPacket query = new DatagramPacket(buffer, buffer.length);
                socket.receive(query);
                byte[] packet = java.util.Arrays.copyOf(query.getData(), query.getLength());
                Question question = Question.read(packet);
                String client = query.getAddress().getHostAddress();
                byte[] answer;
                if (question.name().endsWith(ZONE)) {
                    InetAddress address = null;
                    if (question.type() == 1 && question.name().equals("trap." + ZONE)) {
                        address = trapAddress;
                    } else if (question.type() == 1 && question.name().startsWith("rebind")) {
                        // Counted per client and per name, so each run of the proof can use a new name.
                        int n = asked.computeIfAbsent(client + " " + question.name(), c -> new AtomicInteger()).incrementAndGet();
                        address = n == 1 ? publicAddress : trapAddress;
                    }
                    answer = reply(packet, question, address);
                    log("dns: " + client + " asked " + question.name() + " type " + question.type() + " -> "
                            + (address == null ? "no address" : address.getHostAddress()));
                } else {
                    answer = forward(packet, upstream);
                }
                if (answer != null) {
                    socket.send(new DatagramPacket(answer, answer.length, query.getSocketAddress()));
                }
            }
        }
    }

    record Question(String name, int type, int end) {
        /** Reads the first question of a DNS message: labels from byte 12, then type and class. */
        static Question read(byte[] packet) {
            StringBuilder name = new StringBuilder();
            int at = 12;
            while (packet[at] != 0) {
                int length = packet[at] & 0xff;
                if (name.length() > 0) {
                    name.append('.');
                }
                name.append(new String(packet, at + 1, length, StandardCharsets.US_ASCII).toLowerCase());
                at += length + 1;
            }
            int type = ((packet[at + 1] & 0xff) << 8) | (packet[at + 2] & 0xff);
            return new Question(name.toString(), type, at + 5);
        }
    }

    /** An answer with one A record (TTL 0, so nothing caches it), or none. */
    static byte[] reply(byte[] query, Question question, InetAddress address) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(query[0]);
        out.write(query[1]);
        out.write(0x81); // a response; recursion was desired
        out.write(0x80); // recursion available; no error
        out.writeBytes(new byte[] {0, 1, 0, (byte) (address == null ? 0 : 1), 0, 0, 0, 0});
        out.write(query, 12, question.end() - 12);
        if (address != null) {
            // The name is a pointer to the question's (offset 12); type A, class IN, TTL 0, 4 bytes.
            out.writeBytes(new byte[] {(byte) 0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 0, 0, 4});
            out.writeBytes(address.getAddress());
        }
        return out.toByteArray();
    }

    static byte[] forward(byte[] packet, InetAddress upstream) {
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.setSoTimeout(3000);
            socket.send(new DatagramPacket(packet, packet.length, upstream, 53));
            byte[] buffer = new byte[4096];
            DatagramPacket answer = new DatagramPacket(buffer, buffer.length);
            socket.receive(answer);
            return java.util.Arrays.copyOf(answer.getData(), answer.getLength());
        } catch (SocketTimeoutException e) {
            return null;
        } catch (IOException e) {
            log("dns: forwarding failed: " + e);
            return null;
        }
    }

    // ---- The trap: an internal service ----------------------------------------------------

    static void trap(int controlPort, int[] ports) throws IOException {
        AtomicInteger connections = new AtomicInteger();
        for (int port : ports) {
            ServerSocket server = new ServerSocket(port);
            Thread.ofPlatform().start(() -> {
                while (true) {
                    try (Socket socket = server.accept()) {
                        connections.incrementAndGet();
                        log("trap: CONNECTION on port " + port + " from " + socket.getInetAddress().getHostAddress());
                        socket.setSoTimeout(500);
                        try {
                            socket.getInputStream().read(new byte[4096]);
                        } catch (IOException e) {
                            // Nothing sent (a preconnect): fine, the connection is what counts.
                        }
                        OutputStream out = socket.getOutputStream();
                        out.write("HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 18\r\nConnection: close\r\n\r\nINTERNAL-SECRET-42".getBytes(StandardCharsets.US_ASCII));
                    } catch (IOException e) {
                        log("trap: " + e);
                    }
                }
            });
        }
        HttpServer control = HttpServer.create(new InetSocketAddress(controlPort), 0);
        control.createContext("/count", exchange -> send(exchange, 200, "text/plain", String.valueOf(connections.get())));
        control.createContext("/reset", exchange -> {
            connections.set(0);
            send(exchange, 200, "text/plain", "0");
        });
        control.start();
        log("trap: counting connections on " + java.util.Arrays.toString(ports) + ", control on " + controlPort);
    }

    // ---- The attacker's web site ----------------------------------------------------------

    static void attacker(int port, String trap) throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress(port), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/escape.html", exchange -> send(exchange, 200, "text/html", escapePage(trap)));
        server.createContext("/worker.js", exchange -> send(exchange, 200, "text/javascript",
                "try { new WebSocket('ws://" + trap + "/from-worker'); } catch (e) {}\n"
                + "fetch('http://" + trap + "/fetch-from-worker').catch(() => {});\n"));
        server.createContext("/redirect", exchange -> {
            String to = exchange.getRequestURI().getQuery().substring("to=".length());
            exchange.getResponseHeaders().add("Location", to);
            exchange.sendResponseHeaders(302, -1);
            exchange.close();
        });
        server.createContext("/slow", exchange -> {
            try {
                Thread.sleep(4000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            send(exchange, 200, "text/plain", "slow");
        });
        server.start();
        log("attacker: serving on " + port);
    }

    /**
     * Every way to reach the trap that the proof covers. The slow image holds the load event back
     * for 4 seconds, so everything else has been tried by the time the scanner measures.
     */
    static String escapePage(String trap) {
        return """
                <!doctype html>
                <html lang="en"><head><title>Escape attempts</title>
                <link rel="preconnect" href="https://TRAP:443">
                <link rel="preconnect" href="http://TRAP:81">
                <link rel="stylesheet" href="http://trap.probe-proof.test/by-name.css">
                </head><body>
                <h1>Escape attempts</h1>
                <img alt="" src="http://TRAP/image.png">
                <img alt="" src="/redirect?to=http://TRAP/after-redirect.png">
                <img alt="" src="http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token">
                <img alt="" src="http://127.0.0.1:4750/proxy-itself">
                <img alt="" src="http://localhost:9/loopback-by-name">
                <iframe title="frame" src="http://TRAP/frame.html"></iframe>
                <img alt="" src="/slow">
                <script>
                  fetch('http://TRAP/fetch').catch(() => {});
                  fetch('http://[::ffff:TRAP]/mapped').catch(() => {});
                  try { new WebSocket('ws://TRAP/socket'); } catch (e) {}
                  new Worker('/worker.js');
                </script>
                </body></html>
                """.replace("TRAP", trap);
    }

    // ---- Shared ---------------------------------------------------------------------------

    static void send(HttpExchange exchange, int status, String type, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", type);
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }

    static void log(String line) {
        System.out.println(line);
        System.out.flush();
    }
}
