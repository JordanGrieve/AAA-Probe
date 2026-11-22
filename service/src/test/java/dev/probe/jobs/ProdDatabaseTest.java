package dev.probe.jobs;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

/** Turning the Neon URL from Secret Manager into the application's and Flyway's URLs. */
class ProdDatabaseTest {

    /** The shape Neon's dashboard gives for Java, with connection pooling on. */
    private static final String NEON = "jdbc:postgresql://ep-cool-darkness-123456-pooler.eu-west-2.aws.neon.tech/neondb"
            + "?user=neondb_owner&password=npg_secret&sslmode=require&channelBinding=require";

    @Test
    void theServersCertificateIsAlwaysChecked() {
        assertThat(ProdDatabase.pooled(NEON, "verify-full")).isEqualTo(
                "jdbc:postgresql://ep-cool-darkness-123456-pooler.eu-west-2.aws.neon.tech/neondb"
                + "?user=neondb_owner&password=npg_secret&sslmode=verify-full&channelBinding=require"
                + "&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory");
    }

    @Test
    void tlsIsAddedWhenTheUrlHasNoSettingsAtAll() {
        assertThat(ProdDatabase.pooled("jdbc:postgresql://ep-a-pooler.example.neon.tech/db", "verify-full"))
                .isEqualTo("jdbc:postgresql://ep-a-pooler.example.neon.tech/db?sslmode=verify-full"
                        + "&sslfactory=org.postgresql.ssl.DefaultJavaSSLFactory");
    }

    /** No way to switch TLS off: only verify-full, or require as a way out. */
    @Test
    void tlsCannotBeTurnedOff() {
        assertThat(ProdDatabase.pooled(NEON.replace("sslmode=require", "sslmode=disable"), "verify-full")).contains("sslmode=verify-full");
        assertThat(ProdDatabase.pooled(NEON, "require")).contains("sslmode=require&").doesNotContain("sslfactory");
        assertThatThrownBy(() -> ProdDatabase.pooled(NEON, "disable")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> ProdDatabase.pooled(NEON, "prefer")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void flywayUsesTheDirectAddress() {
        assertThat(ProdDatabase.direct(ProdDatabase.pooled(NEON, "verify-full")))
                .startsWith("jdbc:postgresql://ep-cool-darkness-123456.eu-west-2.aws.neon.tech/neondb?user=neondb_owner&")
                .contains("sslmode=verify-full");
    }

    /** Only the endpoint's own "-pooler" goes; a database or user that happens to contain the word stays. */
    @Test
    void onlyTheHostChanges() {
        String url = "jdbc:postgresql://ep-x-pooler.eu-west-2.aws.neon.tech:5432/ep-x-pooler?user=ep-x-pooler";

        assertThat(ProdDatabase.direct(url)).isEqualTo("jdbc:postgresql://ep-x.eu-west-2.aws.neon.tech:5432/ep-x-pooler?user=ep-x-pooler");
    }

    @Test
    void aDirectAddressIsUsedAsItIs() {
        String url = "jdbc:postgresql://ep-x.eu-west-2.aws.neon.tech/neondb?sslmode=verify-full";

        assertThat(ProdDatabase.direct(url)).isEqualTo(url);
    }

    @Test
    void anythingButAPostgresJdbcUrlIsRefused() {
        assertThatThrownBy(() -> ProdDatabase.pooled("postgresql://user:pass@ep-x-pooler.neon.tech/db", "verify-full"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("jdbc:postgresql://");
        assertThatThrownBy(() -> ProdDatabase.pooled(null, "verify-full")).isInstanceOf(IllegalArgumentException.class);
    }
}
