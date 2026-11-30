#include "src/Search.h"
#include <cstring>
static char input[55]={0},output[256]={0};
static uint32_t lastNodes=0;
extern "C" {
char* input_ptr(){return input;}
char* output_ptr(){return output;}
uint32_t last_nodes(){return lastNodes;}
void initialize(){min2phase::info::init();min2phase::coords::init();}
int32_t solve_budget(uint32_t depth,uint32_t nodes,int32_t stop,int32_t optimal){
 min2phase::Search search;search.nodeLimit=nodes;search.stopLength=stop;
 std::string result=search.solve(std::string(input,54),depth,0x7fffffff,0x7fffffff,optimal?8:0,nullptr);
 lastNodes=search.nodes;memset(output,0,sizeof output);memcpy(output,result.data(),result.size());return result.size();
}
}
extern "C" void emscripten_notify_memory_growth(int) {}
extern "C" __attribute__((noreturn)) void __wasi_proc_exit(unsigned int) {__builtin_trap();}
