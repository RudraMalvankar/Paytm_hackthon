FROM flink:1.20.1-scala_2.12-java17 AS runtime
ADD https://repo.maven.apache.org/maven2/org/apache/flink/flink-sql-connector-kafka/3.3.0-1.20/flink-sql-connector-kafka-3.3.0-1.20.jar /opt/flink/lib/kafka.jar
RUN chmod 644 /opt/flink/lib/kafka.jar
FROM eclipse-temurin:17-jdk AS build
COPY --from=runtime /opt/flink/lib /lib/flink
COPY MerchantProfiles.java /src/MerchantProfiles.java
RUN mkdir /classes && javac -cp '/lib/flink/*' -d /classes /src/MerchantProfiles.java && jar cfe /profiles.jar MerchantProfiles -C /classes .
FROM runtime
COPY --from=build /profiles.jar /opt/flink/usrlib/profiles.jar
RUN mkdir -p /checkpoints && chown flink:flink /checkpoints

