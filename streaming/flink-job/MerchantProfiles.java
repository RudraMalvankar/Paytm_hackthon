import java.time.*;
import java.util.*;
import org.apache.flink.api.common.eventtime.WatermarkStrategy;
import org.apache.flink.api.common.serialization.SimpleStringSchema;
import org.apache.flink.api.common.state.*;
import org.apache.flink.configuration.Configuration;
import org.apache.flink.connector.kafka.source.KafkaSource;
import org.apache.flink.connector.kafka.source.enumerator.initializer.OffsetsInitializer;
import org.apache.flink.connector.kafka.sink.*;
import org.apache.flink.connector.base.DeliveryGuarantee;
import org.apache.flink.streaming.api.environment.StreamExecutionEnvironment;
import org.apache.flink.streaming.api.functions.KeyedProcessFunction;
import org.apache.flink.util.Collector;
import org.apache.flink.shaded.jackson2.com.fasterxml.jackson.databind.*;
import org.apache.flink.shaded.jackson2.com.fasterxml.jackson.databind.node.ObjectNode;
import org.apache.flink.util.OutputTag;

public class MerchantProfiles {
    static final String BROKER = System.getenv().getOrDefault("KAFKA_BOOTSTRAP_SERVERS","kafka:9092");
    static final ObjectMapper JSON = new ObjectMapper();
    static final OutputTag<String> INVALID = new OutputTag<String>("invalid") {};
    static JsonNode read(String value) {
        try { return JSON.readTree(value); }
        catch (Exception error) { throw new IllegalArgumentException("Invalid event"); }
    }

    static KafkaSink<String> sink(String topic) {
        return KafkaSink.<String>builder().setBootstrapServers(BROKER)
            .setRecordSerializer(KafkaRecordSerializationSchema.<String>builder().setTopic(topic)
                .setKeySerializationSchema(v -> read(v).path("merchant_id").asText().getBytes(java.nio.charset.StandardCharsets.UTF_8))
                .setValueSerializationSchema(new SimpleStringSchema()).build())
            .setDeliveryGuarantee(DeliveryGuarantee.AT_LEAST_ONCE).build();
    }

    public static void main(String[] args) throws Exception {
        Configuration configuration = new Configuration();
        String restore = System.getenv("FLINK_RESTORE_PATH");
        if (restore != null) configuration.setString("execution.savepoint.path",restore);
        var env = StreamExecutionEnvironment.getExecutionEnvironment(configuration);
        env.setParallelism(Integer.parseInt(System.getenv().getOrDefault("PROFILE_PARALLELISM","1")));
        env.enableCheckpointing(15000);
        String checkpointDir = System.getenv("FLINK_CHECKPOINT_DIR");
        if (checkpointDir != null) env.getCheckpointConfig().setCheckpointStorage(checkpointDir);
        env.getCheckpointConfig().enableExternalizedCheckpoints(
            org.apache.flink.streaming.api.environment.CheckpointConfig.ExternalizedCheckpointCleanup.RETAIN_ON_CANCELLATION);
        var source = KafkaSource.<String>builder().setBootstrapServers(BROKER)
            .setTopics("stockbridge.payment.v1","stockbridge.procurement.v1","stockbridge.consent.v1")
            .setGroupId("profiles-v1").setStartingOffsets(OffsetsInitializer.earliest())
            .setValueOnlyDeserializer(new SimpleStringSchema()).build();
        var valid = env.fromSource(source, WatermarkStrategy.noWatermarks(),"Kafka signals")
            .process(new org.apache.flink.streaming.api.functions.ProcessFunction<String,String>() {
                public void processElement(String value, Context ctx, Collector<String> out) {
                    try {
                        JsonNode e = read(value);
                        UUID.fromString(e.get("event_id").asText());
                        Instant.parse(e.get("occurred_at").asText());
                        if (e.path("schema_version").asInt()!=1 || e.path("merchant_id").asText().isBlank()
                            || !e.path("consent_epoch").isIntegralNumber()) throw new IllegalArgumentException();
                        String kind=e.path("event_type").asText();
                        if (!Set.of("ConsentWithdrawn","ConsentGranted","DailyQrAggregateUpserted","QuotationReceived",
                                "PurchaseIntentRecorded","PurchaseOrderConfirmed","PurchaseOrderCancelled").contains(kind)
                            || e.path("consent_version").asText().isBlank() || !e.path("source_version").isIntegralNumber())
                            throw new IllegalArgumentException();
                        if (!kind.startsWith("Consent")) {
                            JsonNode payload=e.path("payload");
                            LocalDate day=LocalDate.parse(payload.get("business_date").asText());
                            LocalDate at=Instant.parse(e.get("occurred_at").asText()).atZone(ZoneId.of("Asia/Kolkata")).toLocalDate();
                            boolean daily=kind.equals("DailyQrAggregateUpserted");
                            long age=at.toEpochDay()-day.toEpochDay();
                            if (!payload.path("source_version").isIntegralNumber() || payload.get("source_version").asLong()<1
                                || !payload.path("amount_paise").isIntegralNumber() || payload.get("amount_paise").asLong()<0
                                || age<(daily?1:0) || age>(daily?63:180)
                                || (daily && (!payload.path("tx_count").isIntegralNumber() || payload.get("tx_count").asInt()<0))
                                || (!daily && !payload.path("order_id").asText().matches("ORD-[a-zA-Z0-9-]{1,48}")))
                                throw new IllegalArgumentException();
                        }
                        out.collect(value);
                    } catch (Exception ex) { ctx.output(INVALID,"{\"reason\":\"invalid_source_event\"}"); }
                }
            });
        valid.getSideOutput(INVALID).sinkTo(sink("stockbridge.deadletter.v1"));
        valid.assignTimestampsAndWatermarks(WatermarkStrategy.<String>forBoundedOutOfOrderness(Duration.ofDays(3))
                .withTimestampAssigner((v,t) -> Instant.parse(read(v).get("occurred_at").asText()).toEpochMilli())
                .withIdleness(Duration.ofMinutes(1)))
            .keyBy(v -> read(v).get("merchant_id").asText())
            .process(new Profiles()).uid("merchant-profiles-v1")
            .sinkTo(sink("stockbridge.insights.v1"));
        env.execute("StockBridge merchant profiles");
    }

    public static class Profiles extends KeyedProcessFunction<String,String,String> {
        transient MapState<String,String> days, orders;
        transient ValueState<Long> epoch;
        transient ValueState<Boolean> withdrawn;
        public void open(Configuration config) {
            MapStateDescriptor<String,String> dailyState=new MapStateDescriptor<>("days",String.class,String.class);
            MapStateDescriptor<String,String> orderState=new MapStateDescriptor<>("orders",String.class,String.class);
            dailyState.enableTimeToLive(StateTtlConfig.newBuilder(Duration.ofDays(64)).build());
            orderState.enableTimeToLive(StateTtlConfig.newBuilder(Duration.ofDays(181)).build());
            days = getRuntimeContext().getMapState(dailyState);
            orders = getRuntimeContext().getMapState(orderState);
            epoch = getRuntimeContext().getState(new ValueStateDescriptor<>("epoch",Long.class));
            withdrawn = getRuntimeContext().getState(new ValueStateDescriptor<>("withdrawn",Boolean.class));
        }

        public void processElement(String value, Context ctx, Collector<String> out) throws Exception {
            JsonNode e = read(value), p = e.get("payload");
            long incoming = e.get("consent_epoch").asLong();
            if (epoch.value()!=null && incoming < epoch.value()) return;
            if (epoch.value()==null || incoming > epoch.value()) {
                days.clear(); orders.clear(); epoch.update(incoming); withdrawn.clear();
            }
            String type = e.path("event_type").asText();
            if (type.equals("ConsentWithdrawn")) { withdrawn.update(true); days.clear(); orders.clear(); return; }
            if (Boolean.TRUE.equals(withdrawn.value()) || type.equals("ConsentGranted") || incoming<=0) return;
            LocalDate asOf = Instant.ofEpochMilli(ctx.timestamp()).atZone(ZoneId.of("Asia/Kolkata")).toLocalDate();
            ObjectNode summary = JSON.createObjectNode();
            boolean payment = type.equals("DailyQrAggregateUpserted");
            boolean intent = type.equals("QuotationReceived") || type.equals("PurchaseIntentRecorded");
            if (intent) {
                summary.put("intent",true);
            } else {
                MapState<String,String> state = payment ? days : orders;
                String key = p.get(payment ? "business_date":"order_id").asText();
                if (state.contains(key) && read(state.get(key)).get("source_version").asLong() >= p.get("source_version").asLong()) return;
                ObjectNode record = p.deepCopy();
                record.put("cancelled",type.equals("PurchaseOrderCancelled"));
                state.put(key,record.toString());
                List<Double> recent=new ArrayList<>(), prior=new ArrayList<>(), history=new ArrayList<>();
                long transactionCount=0;
                SortedSet<LocalDate> dates = new TreeSet<>();
                List<String> expired = new ArrayList<>();
                for (var entry : state.entries()) {
                    JsonNode r=read(entry.getValue());
                    LocalDate day=LocalDate.parse(r.get("business_date").asText());
                    long age=asOf.toEpochDay()-day.toEpochDay();
                    if (age>(payment?63:180)) { expired.add(entry.getKey()); continue; }
                    if (r.get("cancelled").asBoolean()) continue;
                    if (!payment) { dates.add(day); continue; }
                    if (age<1 || age>60) continue;
                    double amount=r.get("amount_paise").asDouble();
                    transactionCount+=r.path("tx_count").asLong();
                    history.add(amount);
                    if (age<=7) recent.add(amount); else if(age<=35) prior.add(amount);
                }
                for(String stale:expired) state.remove(stale);
                if (payment) {
                    double avg=mean(history), baseline=mean(prior);
                    summary.put("tx_count_60",transactionCount).put("observed_days",history.size()).put("mean_60_paise",avg)
                        .put("mean_7_paise",mean(recent)).put("mean_prior_28_paise",baseline);
                    double sd=Math.sqrt(history.stream().mapToDouble(x -> (x-avg)*(x-avg)).sum()/Math.max(1,history.size()-1));
                    summary.put("sd_paise",sd).put("cv",avg>0?sd/avg:0);
                    if(recent.size()==7 && prior.size()==28 && baseline>0)
                        summary.put("qr_trend_pct",100*(mean(recent)/baseline-1));
                } else {
                    summary.put("order_days",dates.size());
                    List<Long> intervals=new ArrayList<>();
                    LocalDate last=null;
                    for(LocalDate d:dates) { if(last!=null) intervals.add(d.toEpochDay()-last.toEpochDay()); last=d; }
                    if(intervals.size()>=2) {
                        Collections.sort(intervals);
                        int n=intervals.size();
                        long median=(intervals.get((n-1)/2)+intervals.get(n/2))/2;
                        summary.put("interval_days",median).put("next_due_at",last.plusDays(median-2).toString());
                    }
                }
            }
            ObjectNode projected=e.deepCopy();
            summary.put("as_of",asOf.toString());
            projected.put("event_type",payment?"MerchantFinancialProfileUpdated":intent?"PurchaseIntentDetected":"ProcurementProfileUpdated");
            projected.set("payload",summary);
            out.collect(projected.toString());
        }
        static double mean(List<Double> values) { return values.stream().mapToDouble(x->x).average().orElse(0); }
    }
}

