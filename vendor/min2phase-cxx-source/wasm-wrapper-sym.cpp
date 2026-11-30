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
static int8_t moveBack[48][18];
static bool mapsReady=false;
static min2phase::CubieCube conjugated(const min2phase::CubieCube& source,int symmetry){
 min2phase::CubieCube a=source,b;
 for(int n=0;n<symmetry/16;n++)a.URFConjugate();
 min2phase::coords::cornConjugate(a,symmetry%16,b);
 min2phase::coords::edgeConjugate(a,symmetry%16,b);return b;
}
static void initMaps(){if(mapsReady)return;for(int s=0;s<48;s++)for(int m=0;m<18;m++){
 auto a=conjugated(min2phase::coords::coords.moveCube[m],s);
 for(int n=0;n<18;n++){auto& b=min2phase::coords::coords.moveCube[n];if(memcmp(a.corners,b.corners,8)==0&&memcmp(a.edges,b.edges,12)==0){moveBack[s][n]=m;break;}}
 }mapsReady=true;}
extern "C" int conjugate_input(int symmetry){
 if(symmetry<0||symmetry>=48)return -1;
 const char* colors="URFDLB";int8_t face[54];for(int i=0;i<54;i++){const char* found=strchr(colors,input[i]);if(!found)return -1;face[i]=found-colors;}
 min2phase::CubieCube a;min2phase::CubieCube::toCubieCube(face,a);
 if(a.check()!=0)return -1;
 auto b=conjugated(a,symmetry);auto text=min2phase::CubieCube::toFaceCube(b);memcpy(output,text.data(),54);output[54]=0;return 54;
}
extern "C" int map_move_back(int symmetry,int move){initMaps();return moveBack[symmetry][move];}
