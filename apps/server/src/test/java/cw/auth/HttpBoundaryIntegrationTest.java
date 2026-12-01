package cw.auth;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

import cw.support.DatabaseTestSupport;
import cw.support.DatabaseTestSupport.CodeReply;
import jakarta.servlet.http.Cookie;
import java.math.BigInteger;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.node.ObjectNode;

@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ExtendWith(OutputCaptureExtension.class)
class HttpBoundaryIntegrationTest extends DatabaseTestSupport {
    @Autowired MockMvc mvc;
    @Autowired AuthService auth;
    @Autowired AuthRateLimiter limiter;

    record Login(Cookie cookie, String csrf) {}

    Login login() throws Exception {
        limiter.succeeded("collector", "127.0.0.1");

        String code = ADMIN_CODE;
        MockHttpServletResponse response =
                mvc.perform(
                                post("/api/admin/session")
                                        .header("Origin", "http://localhost:8080")
                                        .contentType("application/json")
                                        .content(json.writeValueAsString(Map.of("code", code))))
                        .andReturn()
                        .getResponse();
        assertThat(response.getStatus()).isEqualTo(200);

        return new Login(
                response.getCookie("cw-admin-dev"),
                json.readTree(response.getContentAsString()).get("csrfToken").asString());
    }

    @Test
    void secretsNeverEnterApplicationLogs(CapturedOutput captured) throws Exception {
        limiter.succeeded("collector", "127.0.0.1");

        String sentinel = "private-code-log-sentinel";
        MockHttpServletResponse response =
                mvc.perform(
                                post("/api/collector/enroll")
                                        .header("X-CW-Collector-Protocol", "2")
                                        .contentType("application/json")
                                        .content(
                                                json.writeValueAsString(
                                                        enrollmentBody(sentinel, 1))))
                        .andReturn()
                        .getResponse();
        assertThat(response.getStatus()).isEqualTo(401);
        assertThat(captured.getAll()).doesNotContain(sentinel, "private-account-sentinel");
        limiter.succeeded("collector", "127.0.0.1");
    }

    @Test
    void alternatePathSpellingsCannotBypassAuthentication() throws Exception {
        for (String path :
                List.of(
                        "/api/admin;ignored/members",
                        "/api/collector;ignored/members",
                        "/api/%61dmin/members",
                        "/api/%63ollector/members")) {
            MockHttpServletResponse response =
                    mvc.perform(get(URI.create(path)).header("X-CW-Collector-Protocol", "2"))
                            .andReturn()
                            .getResponse();
            assertThat(response.getStatus()).as(path).isIn(400, 401, 403, 404);
            assertThat(response.getContentAsString()).doesNotContain("fixture-player");
        }
    }

    @Test
    void matrixPathCannotIssueAnUnauthenticatedAdminCode() throws Exception {
        MockHttpServletResponse response =
                mvc.perform(
                                post("/api/admin;ignored/codes")
                                        .contentType("application/json")
                                        .content("{\"scope\":\"admin\"}"))
                        .andReturn()
                        .getResponse();
        assertThat(response.getStatus()).isIn(400, 401, 403, 404);
        assertThat(jdbc.queryForObject("select count(*) from enrollment_codes", Integer.class))
                .isZero();
    }

    @Test
    void sessionReloadRestoresCsrf() throws Exception {
        Login login = login();
        MockHttpServletResponse response =
                mvc.perform(get("/api/admin/session").cookie(login.cookie()))
                        .andReturn()
                        .getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        assertThat(json.readTree(response.getContentAsString()).get("csrfToken").asString())
                .isEqualTo(login.csrf());
        assertThat(response.getHeader("Cache-Control")).isEqualTo("no-store");
    }

    @Test
    void pageShellIsRevalidatedOnEveryNavigation() throws Exception {
        // A reused shell from before a deploy points at a bundle the server no longer has.
        for (String path : List.of("/", "/matches", "/members/any", "/admin", "/index.html")) {
            MockHttpServletResponse response = mvc.perform(get(path)).andReturn().getResponse();
            assertThat(response.getStatus()).as(path).isEqualTo(200);
            assertThat(response.getHeader("Cache-Control")).as(path).isEqualTo("no-cache");
        }

        assertThat(
                        mvc.perform(get("/api/members"))
                                .andReturn()
                                .getResponse()
                                .getHeader("Cache-Control"))
                .isEqualTo("no-store");
    }

    @Test
    void contentPolicyAdmitsOnlyTheAnalyticsBeaconBesidesTheSite() throws Exception {
        String policy =
                mvc.perform(get("/matches"))
                        .andReturn()
                        .getResponse()
                        .getHeader("Content-Security-Policy");
        assertThat(policy.split("; "))
                .containsExactlyInAnyOrder(
                        "default-src 'self'",
                        "script-src 'self' https://static.cloudflareinsights.com",
                        "connect-src 'self' https://cloudflareinsights.com",
                        "img-src 'self' https://ddragon.leagueoflegends.com",
                        "frame-ancestors 'none'",
                        "object-src 'none'",
                        "base-uri 'self'");
    }

    @Test
    void malformedInputsArePrivateStructuredErrors() throws Exception {
        Login login = login();

        for (String value :
                List.of(
                        "{}",
                        "{\"code\":null}",
                        "{\"code\":\"" + ADMIN_CODE + "\",\"unexpected\":\"private-sentinel\"}",
                        "{\"code\":\"" + ADMIN_CODE + "\",\"code\":\"collector\"}")) {
            MockHttpServletResponse response =
                    mvc.perform(
                                    post("/api/admin/session")
                                            .cookie(login.cookie())
                                            .header("Origin", "http://localhost:8080")
                                            .header("X-CSRF-Token", login.csrf())
                                            .contentType("application/json")
                                            .content(value))
                            .andReturn()
                            .getResponse();
            assertThat(response.getStatus()).isBetween(400, 499);
            assertThat(response.getContentAsString())
                    .contains("code", "retryable")
                    .doesNotContain("private-sentinel", "Exception", "stackTrace");
        }
    }

    @Test
    void bodyCapWorksWithoutContentLength() throws Exception {
        MockHttpServletResponse response =
                mvc.perform(
                                post("/api/collector/enroll")
                                        .header("X-CW-Collector-Protocol", "2")
                                        .contentType("application/json")
                                        .content("x".repeat(ApiSecurityFilter.MAX_BODY_BYTES + 1))
                                        .with(
                                                request -> {
                                                    request.removeHeader("Content-Length");
                                                    return request;
                                                }))
                        .andReturn()
                        .getResponse();
        assertThat(response.getStatus()).isEqualTo(413);
        assertThat(response.getContentAsString()).contains("BODY_TOO_LARGE");
    }

    @Test
    void codeAttemptsLimitedAndSuccessfulLoginResets() throws Exception {
        limiter.succeeded("collector", "127.0.0.1");

        try {
            for (int i = 0; i < 5; i++) {
                assertThat(
                                mvc.perform(
                                                post("/api/collector/enroll")
                                                        .header("X-CW-Collector-Protocol", "2")
                                                        .contentType("application/json")
                                                        .content(
                                                                json.writeValueAsString(
                                                                        enrollmentBody(
                                                                                "invalid-private-code",
                                                                                1))))
                                        .andReturn()
                                        .getResponse()
                                        .getStatus())
                        .isEqualTo(401);
            }

            MockHttpServletResponse blocked =
                    mvc.perform(
                                    post("/api/collector/enroll")
                                            .header("X-CW-Collector-Protocol", "2")
                                            .contentType("application/json")
                                            .content("{\"code\":\"invalid-private-code\"}"))
                            .andReturn()
                            .getResponse();
            assertThat(blocked.getStatus()).isEqualTo(429);
            assertThat(blocked.getHeader("Retry-After")).isEqualTo("600");
            assertThat(blocked.getContentAsString()).doesNotContain("invalid-private-code");
            limiter.succeeded("collector", "127.0.0.1");

            CodeReply code = collectorCode();
            assertThat(
                            mvc.perform(
                                            post("/api/collector/enroll")
                                                    .header("X-CW-Collector-Protocol", "2")
                                                    .contentType("application/json")
                                                    .content(
                                                            json.writeValueAsString(
                                                                    enrollmentBody(
                                                                            code.code(), 1))))
                                    .andReturn()
                                    .getResponse()
                                    .getStatus())
                    .isEqualTo(200);
        } finally {
            limiter.succeeded("collector", "127.0.0.1");
        }
    }

    @Test
    void removedAllowedRolesFieldIsRejectedWithoutAMutation() throws Exception {
        Login login = login();
        long beforeProfile = members.findById("member-1").orElseThrow().profileRevision;
        MockHttpServletResponse response =
                mvc.perform(
                                patch("/api/admin/members/member-1")
                                        .cookie(login.cookie())
                                        .header("Origin", "http://localhost:8080")
                                        .header("X-CSRF-Token", login.csrf())
                                        .contentType("application/json")
                                        .content(
                                                "{\"allowedRoles\":[\"UTILITY\",\"BOTTOM\",\"MIDDLE\",\"JUNGLE\",\"TOP\"]}"))
                        .andReturn()
                        .getResponse();
        assertThat(response.getStatus()).isEqualTo(422);
        assertThat(revision()).isZero();
        assertThat(jobs()).isZero();
        assertThat(members.findById("member-1").orElseThrow().profileRevision)
                .isEqualTo(beforeProfile);
        assertThat(
                        jdbc.queryForObject(
                                "select count(*) from audit_log where action='member_updated'",
                                Integer.class))
                .isZero();
    }

    @Test
    void teamSettingMutationOnlyCreatesWorkOnceAndIdentityCannotChange() throws Exception {
        Login login = login();

        for (int i = 0; i < 2; i++) {
            assertThat(
                            mvc.perform(
                                            patch("/api/admin/members/member-1")
                                                    .cookie(login.cookie())
                                                    .header("Origin", "http://localhost:8080")
                                                    .header("X-CSRF-Token", login.csrf())
                                                    .contentType("application/json")
                                                    .content("{\"active\":false}"))
                                    .andReturn()
                                    .getResponse()
                                    .getStatus())
                    .isEqualTo(200);
        }

        assertThat(revision()).isEqualTo(1);
        assertThat(jobs()).isEqualTo(1);
        assertThat(
                        mvc.perform(
                                        patch("/api/admin/members/member-1")
                                                .cookie(login.cookie())
                                                .header("Origin", "http://localhost:8080")
                                                .header("X-CSRF-Token", login.csrf())
                                                .contentType("application/json")
                                                .content("{\"puuid\":\"different\"}"))
                                .andReturn()
                                .getResponse()
                                .getStatus())
                .isEqualTo(422);
    }

    @Test
    void schemaVersionAndUnknownEnvelopeFieldsNeverCoerce() throws Exception {
        CodeReply code = collectorCode();
        String token = auth.enroll(code.code(), actor(1).puuid()).token();

        for (String version : List.of("1.2", "\"1\"")) {
            String body =
                    "{\"rawMatch\":"
                            + raw()
                            + ",\"schemaVersion\":"
                            + version
                            + ",\"clientSubmissionId\":\"invalid-schema\"}";
            assertThat(
                            mvc.perform(
                                            post("/api/collector/matches/ingest")
                                                    .header("X-CW-Collector-Protocol", "2")
                                                    .header("X-CW-Collector-Protocol", "2")
                                                    .header("Authorization", "Bearer " + token)
                                                    .contentType("application/json")
                                                    .content(body))
                                    .andReturn()
                                    .getResponse()
                                    .getStatus())
                    .isEqualTo(400);
        }

        assertThat(matches.count()).isZero();
    }

    @Test
    void collectorHttpRoundTripKeepsLargeNumericGameId() throws Exception {
        CodeReply code = collectorCode();
        String token = auth.enroll(code.code(), actor(1).puuid()).token();
        ObjectNode r = raw();
        r.put("gameId", new BigInteger("9000000000000000000001"));

        String request =
                json.writeValueAsString(
                        Map.of(
                                "rawMatch",
                                r,
                                "schemaVersion",
                                1,
                                "clientSubmissionId",
                                "http-round-trip"));
        assertThat(
                        mvc.perform(
                                        post("/api/collector/matches/ingest")
                                                .header("X-CW-Collector-Protocol", "2")
                                                .header("X-CW-Collector-Protocol", "2")
                                                .header("Authorization", "Bearer " + token)
                                                .contentType("application/json")
                                                .content(request))
                                .andReturn()
                                .getResponse()
                                .getStatus())
                .isEqualTo(200);

        MockHttpServletResponse response =
                mvc.perform(
                                get("/api/collector/matches/" + KEY)
                                        .header("X-CW-Collector-Protocol", "2")
                                        .header("X-CW-Collector-Protocol", "2")
                                        .header("Authorization", "Bearer " + token))
                        .andReturn()
                        .getResponse();
        assertThat(json.readTree(response.getContentAsString()).at("/match/gameId").asString())
                .isEqualTo("9000000000000000000001");
        assertThat(
                        mvc.perform(
                                        post("/api/collector/matches/" + KEY + "/confirm")
                                                .header("X-CW-Collector-Protocol", "2")
                                                .header("X-CW-Collector-Protocol", "2")
                                                .header("Authorization", "Bearer " + token)
                                                .contentType("application/json")
                                                .content(
                                                        json.writeValueAsString(
                                                                Map.of(
                                                                        "rolesByPuuid",
                                                                        roles(false),
                                                                        "clientSubmissionId",
                                                                        "http-confirm"))))
                                .andReturn()
                                .getResponse()
                                .getStatus())
                .isEqualTo(200);
    }
}
